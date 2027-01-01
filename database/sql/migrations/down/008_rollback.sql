-- =============================================================================
-- Rollback migration 008: Pengaturan instansi
-- =============================================================================
DROP TABLE IF EXISTS pengaturan_instansi;
DELETE FROM schema_migrations WHERE migration = '008_pengaturan_instansi.sql';
