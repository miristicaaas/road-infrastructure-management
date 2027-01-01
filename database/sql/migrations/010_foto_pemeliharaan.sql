-- =============================================================================
-- Migration 010: Foto sebelum & sesudah pada catatan pemeliharaan (riwayat)
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.4+/10.5+.
--
-- Menambahkan kolom foto_sebelum dan foto_sesudah pada tabel riwayat untuk
-- dokumentasi visual laporan pemeliharaan (disimpan di storage/app/uploads).
--
-- Pembatalan: database/sql/migrations/down/010_rollback.sql
-- =============================================================================

ALTER TABLE riwayat
  ADD COLUMN foto_sebelum VARCHAR(40) NULL DEFAULT NULL AFTER kondisi_sesudah,
  ADD COLUMN foto_sesudah VARCHAR(40) NULL DEFAULT NULL AFTER foto_sebelum;
