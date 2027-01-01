# Keamanan

## Melaporkan celah

Jangan membuka issue publik. Gunakan **Security → Report a vulnerability** di halaman repositori ini, lalu jelaskan langkah untuk mengulanginya dan dampaknya. Jangan menguji pada server milik orang lain.

## Perlindungan yang tersedia

- Kata sandi di-hash, minimal 12 karakter, dan wajib diganti setelah direset.
- Verifikasi dua langkah (TOTP) dengan kode pemulihan. Kuncinya dienkripsi, dan setiap kode hanya berlaku sekali.
- Percobaan login dibatasi per akun dari satu IP, per akun dari semua IP, dan per IP.
- Hak akses diperiksa di setiap endpoint. Tes otomatis gagal bila ada endpoint baru tanpa pemeriksaan akses.
- Token CSRF, Content Security Policy, cookie khusus HTTPS di produksi, dan sesi terenkripsi.
- Unggahan diperiksa jenis isinya, diberi nama acak, dan disimpan di luar folder publik.
- Akun database aplikasi tidak dapat mengubah atau menghapus log aktivitas.

## Sebelum dipakai di server

```bash
php artisan sijalan:periksa-keamanan
composer audit
```

Perintah pertama menampilkan konfigurasi yang masih berbahaya beserta cara memperbaikinya. Lanjutkan dengan [panduan deployment](docs/DEPLOY.md).

## Keterbatasan

- Berkas unggahan tidak dipindai antivirus.
- Verifikasi dua langkah bersifat pilihan per akun, belum diwajibkan sistem.
- Serangan dari banyak IP sekaligus masih dapat mengunci login sebuah akun selama 15 menit.
- Proyek ini belum pernah diaudit pihak ketiga. Lakukan pengujian sendiri sebelum menyimpan data penting.
