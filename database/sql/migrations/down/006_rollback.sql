-- =============================================================================
-- Rollback migration 006: ruas_tahunan & tahun_inventaris
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.5+.
--
-- PERINGATAN:
--   Data snapshot ruas tahunan tambahan selain yang ada di tabel master ruas
--   akan dihapus. Tabel master ruas tidak berubah.
--
-- Cara menjalankan:
--   mysql -u root -p sijalan_dev < database/sql/migrations/down/006_rollback.sql
-- =============================================================================

DROP TABLE IF EXISTS ruas_tahunan;
DROP TABLE IF EXISTS tahun_inventaris;

DELETE FROM schema_migrations WHERE migration = '006_ruas_tahunan.sql';
