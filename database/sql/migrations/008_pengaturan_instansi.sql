-- =============================================================================
-- Migration 008: Pengaturan instansi (nama, logo, alamat, kontak, footer laporan)
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.4+/10.5+.
--
-- Jalankan SETELAH backup:
--   mysqldump -u root -p sijalan > backup_sebelum_008.sql
--   php artisan sijalan:migrate-sql
--
-- Pembatalan: database/sql/migrations/down/008_rollback.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS pengaturan_instansi (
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

-- Nilai awal hanya contoh; ganti lewat menu Pengaturan Instansi.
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
