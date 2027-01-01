-- =============================================================================
-- Migration 007: Dukungan dokumen untuk trotoar
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.5+ (dan MariaDB 10.4).
--
-- Jalankan SETELAH backup:
--   mysqldump -u root -p sijalan > backup_sebelum_007.sql
--   php artisan sijalan:migrate-sql
--
-- Pembatalan: database/sql/migrations/down/007_rollback.sql
-- =============================================================================

ALTER TABLE dokumen
    DROP CONSTRAINT chk_dokumen_objek;

ALTER TABLE dokumen
    MODIFY objek ENUM('ruas','jbt','trotoar') NOT NULL,
    ADD COLUMN trotoar_tahun SMALLINT UNSIGNED NULL AFTER jembatan_no,
    ADD COLUMN trotoar_no    SMALLINT UNSIGNED NULL AFTER trotoar_tahun,
    ADD INDEX idx_dokumen_trotoar (trotoar_tahun, trotoar_no),
    ADD INDEX idx_dokumen_tanggal (tanggal),
    ADD CONSTRAINT fk_dokumen_trotoar FOREIGN KEY (trotoar_tahun, trotoar_no)
        REFERENCES trotoar (tahun, no) ON DELETE RESTRICT;

ALTER TABLE dokumen
    ADD CONSTRAINT chk_dokumen_objek CHECK (
        (objek = 'ruas'    AND ruas_id       IS NOT NULL AND jembatan_no IS NULL     AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
        (objek = 'jbt'     AND jembatan_no   IS NOT NULL AND ruas_id     IS NULL     AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
        (objek = 'trotoar' AND trotoar_tahun IS NOT NULL AND trotoar_no  IS NOT NULL AND ruas_id       IS NULL AND jembatan_no IS NULL)
    );
