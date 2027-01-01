-- =============================================================================
-- Migration 011: Galeri foto kegiatan (jumlah foto tidak dibatasi)
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.4+/10.5+.
--
-- 1. Tabel riwayat_foto menampung foto dalam jumlah berapa pun per kegiatan,
--    dengan kategori 'sebelum', 'sesudah', atau 'lampiran'.
-- 2. Kolom riwayat.mode_foto menyimpan pilihan dokumentasi tiap kegiatan:
--      sebelum_sesudah = foto dipisah sebelum/sesudah (boleh ditambah lampiran)
--      lampiran        = lampiran foto saja
-- 3. Foto lama (riwayat.foto_sebelum / foto_sesudah) disalin ke riwayat_foto.
--    Kedua kolom lama sengaja TIDAK dihapus agar versi aplikasi sebelumnya tetap
--    bisa membaca database ini; versi baru tidak lagi memakainya.
--
-- Pembatalan: database/sql/migrations/down/011_rollback.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS riwayat_foto (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  riwayat_id INT UNSIGNED NOT NULL,
  kategori   ENUM('sebelum','sesudah','lampiran') NOT NULL DEFAULT 'lampiran',
  file_path  VARCHAR(40)  NOT NULL,
  keterangan VARCHAR(200) NOT NULL DEFAULT '',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_riwayat_foto_riwayat FOREIGN KEY (riwayat_id) REFERENCES riwayat (id) ON DELETE CASCADE,
  UNIQUE KEY uq_riwayat_foto_file (file_path)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO riwayat_foto (riwayat_id, kategori, file_path)
  SELECT id, 'sebelum', foto_sebelum FROM riwayat WHERE foto_sebelum IS NOT NULL AND foto_sebelum <> '';

INSERT IGNORE INTO riwayat_foto (riwayat_id, kategori, file_path)
  SELECT id, 'sesudah', foto_sesudah FROM riwayat WHERE foto_sesudah IS NOT NULL AND foto_sesudah <> '';

ALTER TABLE riwayat
  ADD COLUMN mode_foto ENUM('sebelum_sesudah','lampiran') NOT NULL DEFAULT 'sebelum_sesudah' AFTER kondisi_sesudah;
