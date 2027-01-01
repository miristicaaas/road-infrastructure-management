# Catatan perubahan

## 1.1.0 - 2027-01-02

### Ditambahkan
- Verifikasi dua langkah (TOTP) dengan kode QR dan kode pemulihan.
- `sijalan:demo` untuk mengisi data contoh fiktif.
- `sijalan:periksa-keamanan` dan `sijalan:matikan-2fa`.
- Pengujian otomatis di GitHub Actions pada PHP 8.2 dan 8.4 dengan MySQL 8.
- Lisensi MIT.

### Diubah
- Salah login berulang dari satu IP tidak lagi mengunci pemilik akun di IP lain.
- Sesi dienkripsi, header keamanan dilengkapi, dan jawaban API tidak disimpan di cache.
- `hak_akses_aplikasi.sql` menolak dijalankan selama kata sandi contohnya belum diganti.

### Dihapus
- Vite, Tailwind, dan paket npm yang tidak dipakai.

**Memperbarui dari 1.0.0:** backup database, lalu jalankan `php artisan sijalan:migrate-sql`.

## 1.0.0 - 2027-01-02

- Rilis awal tanpa data instansi, dengan wilayah kerja yang dapat diatur lewat `.env`.
