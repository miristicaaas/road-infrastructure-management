-- =============================================================================
-- Rollback migration 009: Kunci tahun inventaris & status kondisi trotoar
-- =============================================================================
ALTER TABLE tahun_inventaris
  DROP FOREIGN KEY fk_tahun_inventaris_locked_by,
  DROP COLUMN dikunci_oleh,
  DROP COLUMN dikunci_pada,
  DROP COLUMN terkunci;

ALTER TABLE trotoar
  DROP INDEX idx_trotoar_kondisi,
  DROP COLUMN kondisi;

DELETE FROM schema_migrations WHERE migration = '009_kunci_tahun_dan_kondisi_trotoar.sql';
