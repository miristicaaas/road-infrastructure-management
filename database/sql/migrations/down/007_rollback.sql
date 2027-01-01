-- =============================================================================
-- Rollback migration 007: Dukungan dokumen untuk trotoar
-- =============================================================================
-- PERINGATAN: Dokumen yang terkait ke trotoar akan dihapus terlebih dahulu
-- agar kolom trotoar_tahun dan trotoar_no dapat dilepas dengan bersih.
--
-- Cara menjalankan:
--   mysql -u root -p sijalan < database/sql/migrations/down/007_rollback.sql
-- =============================================================================

DELETE FROM dokumen WHERE objek = 'trotoar';

ALTER TABLE dokumen
    DROP CONSTRAINT chk_dokumen_objek,
    DROP FOREIGN KEY fk_dokumen_trotoar,
    DROP INDEX idx_dokumen_trotoar,
    DROP INDEX idx_dokumen_tanggal,
    DROP COLUMN trotoar_no,
    DROP COLUMN trotoar_tahun,
    MODIFY objek ENUM('ruas','jbt') NOT NULL;

ALTER TABLE dokumen
    ADD CONSTRAINT chk_dokumen_objek CHECK (
        (objek = 'ruas' AND ruas_id IS NOT NULL AND jembatan_no IS NULL) OR
        (objek = 'jbt'  AND jembatan_no IS NOT NULL AND ruas_id IS NULL)
    );

DELETE FROM schema_migrations WHERE migration = '007_dokumen_trotoar.sql';
