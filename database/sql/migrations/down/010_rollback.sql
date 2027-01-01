-- =============================================================================
-- Rollback migration 010: Foto sebelum & sesudah pemeliharaan
-- =============================================================================
ALTER TABLE riwayat
  DROP COLUMN foto_sesudah,
  DROP COLUMN foto_sebelum;

DELETE FROM schema_migrations WHERE migration = '010_foto_pemeliharaan.sql';
