-- =============================================================================
-- Migration 012: Catatan perubahan kondisi yang benar-benar dibuat tiap kegiatan
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.4+/10.5+.
--
-- Kolom riwayat.efek_kondisi (JSON dalam teks) menyimpan kondisi aset tepat
-- sebelum dan sesudah kegiatan diterapkan, supaya menghapus atau mengubah
-- kegiatan hanya mengembalikan perubahan itu.
--   NULL = kegiatan lama, perubahannya tidak tercatat (kondisi aset tidak disentuh)
--   {}   = kegiatan tidak mengubah kondisi aset
--
-- Data yang sudah ada tidak diubah.
-- Pembatalan: database/sql/migrations/down/012_rollback.sql
-- =============================================================================

ALTER TABLE riwayat
  ADD COLUMN efek_kondisi TEXT NULL DEFAULT NULL AFTER kondisi_sesudah;
