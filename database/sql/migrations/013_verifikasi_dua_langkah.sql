-- =============================================================================
-- Migration 013: Verifikasi dua langkah (2FA) & jenis percobaan login gagal
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.5+. Instalasi baru dari schema.sql
-- sudah memuat perubahan ini.
--
-- Pembatalan: database/sql/migrations/down/013_rollback.sql
-- =============================================================================

ALTER TABLE users
  ADD COLUMN totp_rahasia   TEXT            NULL DEFAULT NULL COMMENT 'Kunci TOTP terenkripsi dengan APP_KEY',
  ADD COLUMN totp_aktif_pada DATETIME       NULL DEFAULT NULL COMMENT 'NULL berarti 2FA belum aktif',
  ADD COLUMN totp_langkah   BIGINT UNSIGNED NULL DEFAULT NULL COMMENT 'Langkah waktu terakhir yang dipakai, mencegah kode dipakai ulang',
  ADD COLUMN totp_pemulihan TEXT            NULL DEFAULT NULL COMMENT 'JSON berisi hash kode pemulihan';

ALTER TABLE login_attempts
  ADD COLUMN jenis VARCHAR(10) NOT NULL DEFAULT 'sandi' COMMENT 'sandi atau 2fa';
