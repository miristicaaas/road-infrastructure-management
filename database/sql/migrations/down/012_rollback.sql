-- =============================================================================
-- Rollback migration 012: Catatan perubahan kondisi tiap kegiatan
-- =============================================================================
ALTER TABLE riwayat DROP COLUMN efek_kondisi;

DELETE FROM schema_migrations WHERE migration = '012_efek_kondisi_kegiatan.sql';
