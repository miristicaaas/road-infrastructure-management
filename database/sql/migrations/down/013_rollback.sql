-- Pembatalan migration 013. Semua pengguna kembali login tanpa verifikasi dua langkah.
ALTER TABLE users
  DROP COLUMN totp_rahasia,
  DROP COLUMN totp_aktif_pada,
  DROP COLUMN totp_langkah,
  DROP COLUMN totp_pemulihan;

ALTER TABLE login_attempts DROP COLUMN jenis;
