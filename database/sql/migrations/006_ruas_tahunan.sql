-- =============================================================================
-- Migration 006: Dimensi tahun untuk ruas jalan (ruas_tahunan) & tahun_inventaris
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.5+.
--
-- Jalankan SETELAH backup:
--   mysqldump -u root -p sijalan_dev > backup_sebelum_006.sql
--   php artisan sijalan:migrate-sql
--
-- Prinsip:
--   - Tabel ruas tidak diubah.
--   - Data ruas yang sudah ada disalin ke ruas_tahunan untuk tahun 2026
--     (selaras dengan migration 003_jembatan_tahunan.sql).
--   - Kondisi historis tahun lain tidak dikarang; tahun tanpa catatan tampil
--     sebagai "belum ada data".
--
-- Pembatalan: database/sql/migrations/down/006_rollback.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS tahun_inventaris (
  tahun      SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  keterangan VARCHAR(200)      NOT NULL DEFAULT '',
  created_by INT UNSIGNED      NULL     DEFAULT NULL,
  created_at DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tahun_inventaris_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ruas_tahunan (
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

-- Daftarkan tahun awal 2026 serta tahun yang sudah ada di jembatan_tahunan & trotoar.
INSERT IGNORE INTO tahun_inventaris (tahun, keterangan) VALUES
  (2026, 'Tahun data awal');

INSERT IGNORE INTO tahun_inventaris (tahun, keterangan)
  SELECT DISTINCT tahun, 'Terdeteksi dari data jembatan' FROM jembatan_tahunan;

INSERT IGNORE INTO tahun_inventaris (tahun, keterangan)
  SELECT DISTINCT tahun, 'Terdeteksi dari data trotoar' FROM trotoar;

-- Salin data ruas yang ada sebagai snapshot tahun 2026 tanpa mengubah tabel ruas.
INSERT IGNORE INTO ruas_tahunan
  (tahun, ruas_id, panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan)
SELECT 2026, id, panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan
FROM ruas;
