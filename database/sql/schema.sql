-- Tanpa ini, klien mysql ber-charset bawaan latin1 menyimpan "—" sebagai "â€”".
SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS sijalan CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sijalan;

-- =============================================================================
-- Skema lengkap SI-JALAN (mencakup migration 001 s.d. 013)
-- =============================================================================
-- Instalasi baru (lihat docs/MIGRASI.md):
--   1. mysql -u root -p < database/sql/schema.sql
--   2. php artisan migrate --force               (tabel pendukung Laravel: sessions, cache, jobs)
--   3. php artisan sijalan:create-admin <username> "<nama>" --role="Super Admin"
--
-- Jangan jalankan ulang schema.sql pada database yang sudah berisi data.
-- =============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  migration  VARCHAR(100) NOT NULL PRIMARY KEY,
  applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Migration 001 s.d. 013 sudah terintegrasi penuh di skema ini.
INSERT IGNORE INTO schema_migrations (migration) VALUES
  ('001_login_attempts.sql'),
  ('002_audit_log.sql'),
  ('003_jembatan_tahunan.sql'),
  ('004_riwayat_trotoar.sql'),
  ('005_roles_dan_akun.sql'),
  ('006_ruas_tahunan.sql'),
  ('007_dokumen_trotoar.sql'),
  ('008_pengaturan_instansi.sql'),
  ('009_kunci_tahun_dan_kondisi_trotoar.sql'),
  ('010_foto_pemeliharaan.sql'),
  ('011_galeri_foto_kegiatan.sql'),
  ('012_efek_kondisi_kegiatan.sql'),
  ('013_verifikasi_dua_langkah.sql');

CREATE TABLE users (
  id                   INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  username             VARCHAR(50)   NOT NULL UNIQUE,
  full_name            VARCHAR(100)  NOT NULL,
  password_hash        VARCHAR(255)  NOT NULL,
  password_version     INT UNSIGNED  NOT NULL DEFAULT 1
                         COMMENT 'Dinaikkan saat reset atau ganti password untuk membatalkan sesi lama',
  must_change_password TINYINT(1)    NOT NULL DEFAULT 0
                         COMMENT '1 berarti pengguna wajib mengganti password saat login berikutnya',
  role                 ENUM('Super Admin','Admin') NOT NULL DEFAULT 'Admin',
  is_active            TINYINT(1)    NOT NULL DEFAULT 1,
  last_login_at        DATETIME      NULL     DEFAULT NULL,
  created_by           INT UNSIGNED  NULL     DEFAULT NULL
                         COMMENT 'ID pengguna pembuat akun, NULL bila dibuat lewat CLI',
  created_at           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  totp_rahasia         TEXT            NULL DEFAULT NULL COMMENT 'Kunci TOTP terenkripsi dengan APP_KEY',
  totp_aktif_pada      DATETIME        NULL DEFAULT NULL COMMENT 'NULL berarti 2FA belum aktif',
  totp_langkah         BIGINT UNSIGNED NULL DEFAULT NULL COMMENT 'Langkah waktu terakhir yang dipakai, mencegah kode dipakai ulang',
  totp_pemulihan       TEXT            NULL DEFAULT NULL COMMENT 'JSON berisi hash kode pemulihan',
  INDEX idx_users_role       (role),
  INDEX idx_users_updated_at (updated_at),
  CONSTRAINT fk_users_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE login_attempts (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  username     VARCHAR(100) NOT NULL,
  ip           VARCHAR(45)  NOT NULL,
  attempted_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  jenis        VARCHAR(10)  NOT NULL DEFAULT 'sandi' COMMENT 'sandi atau 2fa',
  INDEX idx_login_attempts_username_attempted_at (username, attempted_at),
  INDEX idx_login_attempts_ip_attempted_at       (ip,       attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE audit_log (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NULL,
  username    VARCHAR(100) NOT NULL,
  role        VARCHAR(20)  NULL     DEFAULT NULL,
  aksi        VARCHAR(40)  NOT NULL,
  entitas     VARCHAR(40)  NOT NULL,
  kunci       VARCHAR(60)  NOT NULL,
  hasil       VARCHAR(20)  NOT NULL DEFAULT 'berhasil',
  sebelum     JSON NULL,
  sesudah     JSON NULL,
  ip          VARCHAR(45)  NOT NULL,
  dibuat_pada DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_log_entitas_kunci (entitas, kunci),
  INDEX idx_audit_log_dibuat_pada   (dibuat_pada),
  INDEX idx_audit_log_user_id       (user_id),
  INDEX idx_audit_log_aksi          (aksi),
  INDEX idx_audit_log_hasil         (hasil)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE tahun_inventaris (
  tahun        SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  keterangan   VARCHAR(200)      NOT NULL DEFAULT '',
  terkunci     TINYINT(1)        NOT NULL DEFAULT 0,
  dikunci_pada DATETIME          NULL     DEFAULT NULL,
  dikunci_oleh INT UNSIGNED      NULL     DEFAULT NULL,
  created_by   INT UNSIGNED      NULL     DEFAULT NULL,
  created_at   DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tahun_inventaris_user      FOREIGN KEY (created_by)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tahun_inventaris_locked_by FOREIGN KEY (dikunci_oleh) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Satu-satunya isi awal: tahun berjalan, agar aplikasi langsung dapat dipakai.
INSERT IGNORE INTO tahun_inventaris (tahun, keterangan) VALUES (YEAR(CURDATE()), 'Tahun data awal');

CREATE TABLE ruas (
  id            INT UNSIGNED PRIMARY KEY,
  nama          VARCHAR(150)  NOT NULL,
  kecamatan     VARCHAR(40)   NOT NULL,
  akses         CHAR(1)       NOT NULL DEFAULT 'N',
  panjang_km    DECIMAL(8,3)  NOT NULL,
  lebar_m       DECIMAL(6,2)  NOT NULL,
  perkerasan_km JSON          NOT NULL, -- 5 nilai: Hotmix, Lapen, Beton, Telford, Tanah
  kondisi_km    JSON          NOT NULL, -- 4 nilai: Baik, Sedang, Rusak Ringan, Rusak Berat
  lhr           VARCHAR(50)   NOT NULL DEFAULT '',
  keterangan    TEXT          NULL,
  maps_url      VARCHAR(500)  NOT NULL DEFAULT '',
  lat           DECIMAL(9,6)  NULL,
  lng           DECIMAL(9,6)  NULL,
  updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_ruas_kecamatan (kecamatan)
);

CREATE TABLE ruas_tahunan (
  tahun         SMALLINT UNSIGNED NOT NULL,
  ruas_id       INT UNSIGNED      NOT NULL,
  panjang_km    DECIMAL(8,3)      NOT NULL,
  lebar_m       DECIMAL(6,2)      NOT NULL,
  perkerasan_km JSON              NOT NULL,
  kondisi_km    JSON              NOT NULL,
  lhr           VARCHAR(50)       NOT NULL DEFAULT '',
  keterangan    TEXT              NULL,
  updated_at    TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tahun, ruas_id),
  INDEX idx_ruas_tahunan_ruas (ruas_id),
  CONSTRAINT fk_ruas_tahunan_ruas FOREIGN KEY (ruas_id) REFERENCES ruas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE jembatan (
  no            VARCHAR(16)   PRIMARY KEY,           -- format <WILAYAH_KODE>.NNN.SSS atau <WILAYAH_KODE>.JPO.SSS
  nama          VARCHAR(150)  NOT NULL,
  ruas_id       INT UNSIGNED  NULL,
  kecamatan     VARCHAR(40)   NOT NULL,
  panjang_m     DECIMAL(8,2)  NOT NULL,
  lebar_m       DECIMAL(6,2)  NOT NULL,
  bentang       SMALLINT UNSIGNED NOT NULL,
  tipe          JSON          NOT NULL,              -- 4 komponen: bangunan atas, bangunan bawah, fondasi, lantai
  kondisi       JSON          NOT NULL,              -- kode 0-5 untuk tiap komponen
  tipe_struktur VARCHAR(60)   NOT NULL DEFAULT '',
  sta           VARCHAR(30)   NOT NULL DEFAULT '',
  maps_url      VARCHAR(500)  NOT NULL DEFAULT '',
  lat           DECIMAL(9,6)  NULL,
  lng           DECIMAL(9,6)  NULL,
  updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_jembatan_ruas FOREIGN KEY (ruas_id) REFERENCES ruas (id) ON DELETE RESTRICT,
  INDEX idx_jembatan_ruas (ruas_id)
);

CREATE TABLE jembatan_tahunan (
  tahun         SMALLINT UNSIGNED NOT NULL,
  no            VARCHAR(16)   NOT NULL,
  nama          VARCHAR(150)  NOT NULL,
  ruas_id       INT UNSIGNED  NULL,
  kecamatan     VARCHAR(40)   NOT NULL,
  panjang_m     DECIMAL(8,2)  NOT NULL,
  lebar_m       DECIMAL(6,2)  NOT NULL,
  bentang       SMALLINT UNSIGNED NOT NULL,
  tipe          JSON          NOT NULL,
  kondisi       JSON          NOT NULL,
  tipe_struktur VARCHAR(60)   NOT NULL DEFAULT '',
  sta           VARCHAR(30)   NOT NULL DEFAULT '',
  maps_url      VARCHAR(500)  NOT NULL DEFAULT '',
  lat           DECIMAL(9,6)  NULL,
  lng           DECIMAL(9,6)  NULL,
  updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tahun, no),
  INDEX idx_jembatan_tahunan_no   (no),
  INDEX idx_jembatan_tahunan_ruas (ruas_id),
  CONSTRAINT fk_jembatan_tahunan_no   FOREIGN KEY (no)      REFERENCES jembatan (no) ON DELETE CASCADE,
  CONSTRAINT fk_jembatan_tahunan_ruas FOREIGN KEY (ruas_id) REFERENCES ruas (id)      ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE trotoar (
  tahun       SMALLINT UNSIGNED NOT NULL,
  no          SMALLINT UNSIGNED NOT NULL,
  jalan       VARCHAR(200) NOT NULL,
  kecamatan   VARCHAR(40) NOT NULL,
  kegiatan    VARCHAR(500) NOT NULL,
  nilai       BIGINT UNSIGNED NULL,
  pelaksana   VARCHAR(150) NOT NULL DEFAULT '',
  panjang_m   DECIMAL(8,2) NULL,
  lebar       VARCHAR(100) NOT NULL DEFAULT '',
  kondisi     TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0=Baik, 1=Sedang, 2=Rusak Ringan, 3=Rusak Berat',
  PRIMARY KEY (tahun, no),
  INDEX idx_trotoar_kecamatan (kecamatan),
  INDEX idx_trotoar_kondisi (kondisi)
);

CREATE TABLE riwayat (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  objek           ENUM('ruas','jbt','trotoar') NOT NULL,
  ruas_id         INT UNSIGNED  NULL,
  jembatan_no     VARCHAR(16)   NULL,
  trotoar_tahun   SMALLINT UNSIGNED NULL,
  trotoar_no      SMALLINT UNSIGNED NULL,
  tahun           SMALLINT UNSIGNED NOT NULL,
  jenis           VARCHAR(60)   NOT NULL,
  panjang_km      DECIMAL(8,3)  NOT NULL DEFAULT 0,
  lokasi          VARCHAR(200)  NOT NULL DEFAULT '',
  uraian          VARCHAR(500)  NOT NULL DEFAULT '',
  sumber_dana     VARCHAR(100)  NOT NULL DEFAULT '',
  nilai           BIGINT UNSIGNED NOT NULL DEFAULT 0,
  kontraktor      VARCHAR(150)  NOT NULL DEFAULT '',
  kondisi_sebelum TINYINT UNSIGNED NULL,
  kondisi_sesudah TINYINT UNSIGNED NULL,
  efek_kondisi    TEXT          NULL DEFAULT NULL,  -- JSON kondisi aset sebelum/sesudah diterapkan, lihat migration 012
  mode_foto       ENUM('sebelum_sesudah','lampiran') NOT NULL DEFAULT 'sebelum_sesudah',
  foto_sebelum    VARCHAR(40)   NULL DEFAULT NULL,  -- usang sejak migration 011, lihat riwayat_foto
  foto_sesudah    VARCHAR(40)   NULL DEFAULT NULL,  -- usang sejak migration 011, lihat riwayat_foto
  created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_riwayat_ruas     FOREIGN KEY (ruas_id)                   REFERENCES ruas      (id)        ON DELETE RESTRICT,
  CONSTRAINT fk_riwayat_jembatan FOREIGN KEY (jembatan_no)               REFERENCES jembatan (no)        ON DELETE RESTRICT,
  CONSTRAINT fk_riwayat_trotoar  FOREIGN KEY (trotoar_tahun, trotoar_no) REFERENCES trotoar   (tahun, no) ON DELETE RESTRICT,
  CONSTRAINT chk_riwayat_objek CHECK (
    (objek = 'ruas'    AND ruas_id       IS NOT NULL AND jembatan_no IS NULL     AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
    (objek = 'jbt'     AND jembatan_no   IS NOT NULL AND ruas_id     IS NULL     AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
    (objek = 'trotoar' AND trotoar_tahun IS NOT NULL AND trotoar_no  IS NOT NULL AND ruas_id       IS NULL AND jembatan_no IS NULL)
  ),
  INDEX idx_riwayat_tahun   (tahun),
  INDEX idx_riwayat_trotoar (trotoar_tahun, trotoar_no)
);

-- Foto dokumentasi kegiatan; jumlah per kegiatan tidak dibatasi.
CREATE TABLE riwayat_foto (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  riwayat_id INT UNSIGNED NOT NULL,
  kategori   ENUM('sebelum','sesudah','lampiran') NOT NULL DEFAULT 'lampiran',
  file_path  VARCHAR(40)  NOT NULL,                 -- nama acak di storage/app/uploads
  keterangan VARCHAR(200) NOT NULL DEFAULT '',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_riwayat_foto_riwayat FOREIGN KEY (riwayat_id) REFERENCES riwayat (id) ON DELETE CASCADE,
  UNIQUE KEY uq_riwayat_foto_file (file_path)
);

CREATE TABLE dokumen (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  objek          ENUM('ruas','jbt','trotoar') NOT NULL,
  ruas_id        INT UNSIGNED NULL,
  jembatan_no    VARCHAR(16) NULL,
  trotoar_tahun  SMALLINT UNSIGNED NULL,
  trotoar_no     SMALLINT UNSIGNED NULL,
  riwayat_id     INT UNSIGNED NULL,
  kategori       VARCHAR(60)  NOT NULL,
  judul          VARCHAR(200) NOT NULL,
  nomor          VARCHAR(100) NOT NULL DEFAULT '',
  tanggal        DATE NULL,
  keterangan     VARCHAR(500) NOT NULL DEFAULT '',
  url            VARCHAR(500) NOT NULL DEFAULT '',
  file_path      VARCHAR(40)  NULL,                 -- nama acak di storage/uploads
  file_nama      VARCHAR(255) NULL,                 -- nama asli untuk tampilan dan unduhan
  file_tipe      VARCHAR(100) NULL,
  file_ukuran    INT UNSIGNED NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dokumen_ruas     FOREIGN KEY (ruas_id)                   REFERENCES ruas      (id)        ON DELETE RESTRICT,
  CONSTRAINT fk_dokumen_jembatan FOREIGN KEY (jembatan_no)               REFERENCES jembatan (no)        ON DELETE RESTRICT,
  CONSTRAINT fk_dokumen_trotoar  FOREIGN KEY (trotoar_tahun, trotoar_no) REFERENCES trotoar   (tahun, no) ON DELETE RESTRICT,
  CONSTRAINT fk_dokumen_riwayat  FOREIGN KEY (riwayat_id)                REFERENCES riwayat   (id)        ON DELETE SET NULL,
  CONSTRAINT chk_dokumen_objek CHECK (
    (objek = 'ruas'    AND ruas_id       IS NOT NULL AND jembatan_no IS NULL     AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
    (objek = 'jbt'     AND jembatan_no   IS NOT NULL AND ruas_id     IS NULL     AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
    (objek = 'trotoar' AND trotoar_tahun IS NOT NULL AND trotoar_no  IS NOT NULL AND ruas_id       IS NULL AND jembatan_no IS NULL)
  ),
  INDEX idx_dokumen_trotoar (trotoar_tahun, trotoar_no),
  INDEX idx_dokumen_tanggal (tanggal)
);

CREATE TABLE pengaturan_instansi (
  id              TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  nama_instansi   VARCHAR(200)     NOT NULL,
  unit_kerja      VARCHAR(100)     NOT NULL,
  kota            VARCHAR(100)     NOT NULL,
  tagline         VARCHAR(200)     NOT NULL,
  alamat          VARCHAR(300)     NOT NULL DEFAULT '',
  kontak          VARCHAR(150)     NOT NULL DEFAULT '',
  footer_laporan  VARCHAR(300)     NOT NULL DEFAULT '',
  logo_path       VARCHAR(80)      NULL     DEFAULT NULL,
  updated_by      INT UNSIGNED     NULL     DEFAULT NULL,
  updated_at      DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pengaturan_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Identitas contoh; ganti lewat menu Pengaturan Instansi.
INSERT IGNORE INTO pengaturan_instansi
  (id, nama_instansi, unit_kerja, kota, tagline, alamat, kontak, footer_laporan)
VALUES (
  1,
  'Dinas Pekerjaan Umum dan Penataan Ruang Kota Contoh',
  'BINA MARGA',
  'Kota Contoh',
  'Sistem Infrastruktur Jalan',
  '',
  '',
  'Dinas Pekerjaan Umum dan Penataan Ruang Kota Contoh — Bidang Bina Marga'
);
