-- =============================================================================
-- Migration 009: Kunci tahun inventaris (Super Admin) & status kondisi trotoar
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.4+/10.5+.
--
-- 1. Menambah status kunci pada tahun_inventaris agar Super Admin dapat
--    mengunci tahun yang sudah lewat (dan membukanya kembali bila perlu diubah).
-- 2. Menambah status kondisi pada trotoar mengikuti skala jalan:
--    0 = Baik, 1 = Sedang, 2 = Rusak Ringan, 3 = Rusak Berat.
--    Seluruh data trotoar yang sudah ada otomatis bernilai 0 (Baik).
--
-- Pembatalan: database/sql/migrations/down/009_rollback.sql
-- =============================================================================

ALTER TABLE tahun_inventaris
  ADD COLUMN terkunci     TINYINT(1)   NOT NULL DEFAULT 0 AFTER keterangan,
  ADD COLUMN dikunci_pada DATETIME     NULL DEFAULT NULL AFTER terkunci,
  ADD COLUMN dikunci_oleh INT UNSIGNED NULL DEFAULT NULL AFTER dikunci_pada,
  ADD CONSTRAINT fk_tahun_inventaris_locked_by
    FOREIGN KEY (dikunci_oleh) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE trotoar
  ADD COLUMN kondisi TINYINT UNSIGNED NOT NULL DEFAULT 0
    COMMENT '0=Baik, 1=Sedang, 2=Rusak Ringan, 3=Rusak Berat'
    AFTER lebar,
  ADD INDEX idx_trotoar_kondisi (kondisi);
