-- =============================================================================
-- Rollback migration 011: Galeri foto kegiatan
-- =============================================================================
-- PERHATIAN: versi lama hanya mengenal satu foto sebelum dan satu foto sesudah.
-- Foto pertama tiap kategori dikembalikan ke kolom lama; foto selebihnya hilang
-- dari aplikasi (berkasnya tetap ada di storage/app/uploads).
-- =============================================================================
UPDATE riwayat w SET
  w.foto_sebelum = (SELECT f.file_path FROM riwayat_foto f WHERE f.riwayat_id = w.id AND f.kategori = 'sebelum' ORDER BY f.id LIMIT 1),
  w.foto_sesudah = (SELECT f.file_path FROM riwayat_foto f WHERE f.riwayat_id = w.id AND f.kategori = 'sesudah' ORDER BY f.id LIMIT 1);

ALTER TABLE riwayat DROP COLUMN mode_foto;

DROP TABLE riwayat_foto;

DELETE FROM schema_migrations WHERE migration = '011_galeri_foto_kegiatan.sql';
