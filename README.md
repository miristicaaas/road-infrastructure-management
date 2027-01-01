# Sistem Infrastruktur Jalan

[![Uji](https://github.com/miristicaaas/road-infrastructure-management/actions/workflows/uji.yml/badge.svg)](https://github.com/miristicaaas/road-infrastructure-management/actions/workflows/uji.yml)

Template aplikasi web untuk mengelola data **jalan, jembatan, dan trotoar** di tingkat kabupaten/kota, lengkap dengan peta, kegiatan pemeliharaan, dokumen, dan laporan siap cetak. Dibangun dengan **Laravel 12** dan JavaScript tanpa framework frontend.

![Dashboard](docs/gambar/dashboard.jpg)

| Peta kondisi | Laporan siap cetak |
|---|---|
| ![Peta](docs/gambar/peta.jpg) | ![Laporan](docs/gambar/laporan.jpg) |
| **Data ruas jalan** | **Kegiatan pemeliharaan** |
| ![Ruas jalan](docs/gambar/ruas.jpg) | ![Kegiatan](docs/gambar/kegiatan.jpg) |

<sub>Semua nama, angka, dan lokasi pada gambar adalah data demo fiktif. Peta © kontributor OpenStreetMap.</sub>

## Fitur

- **Inventaris tahunan**: ruas jalan, jembatan, dan trotoar dicatat per tahun, dan tahun yang selesai bisa dikunci.
- **Dashboard dan peta**: ringkasan kondisi, sebaran per kecamatan, dan perbandingan antartahun.
- **Kegiatan dan dokumen**: riwayat pemeliharaan, foto sebelum/sesudah, dan arsip yang bisa dibuka di aplikasi.
- **Impor Excel pintar**: mengenali susunan kolom yang berbeda-beda, menampilkan pratinjau, dan melaporkan baris yang salah.
- **Keamanan**: verifikasi dua langkah, peran Admin dan Super Admin, pembatasan login, dan log aktivitas.

## Coba dalam beberapa menit

Siapkan PHP 8.2+, Composer, dan MySQL 8.0.16+ atau MariaDB 10.5+ (misalnya lewat XAMPP).

```bash
git clone https://github.com/miristicaaas/road-infrastructure-management.git
cd road-infrastructure-management
composer install
cp .env.example .env
php artisan key:generate
mysql -u root -p < database/sql/schema.sql
```

Isi `DB_USERNAME` dan `DB_PASSWORD` di `.env`, lalu:

```bash
php artisan migrate --force
php artisan sijalan:create-admin superadmin "Nama Anda"
php artisan sijalan:demo
php artisan serve
```

Buka `http://127.0.0.1:8000`. Lewati `sijalan:demo` jika ingin mulai dengan data kosong. Di Windows, jalankan perintah `mysql` lewat Command Prompt karena PowerShell tidak mendukung tanda `<`.

## Pakai untuk daerah Anda

Klik **Use this template** di halaman repositori untuk membuat salinan sendiri, lalu sesuaikan tiga hal berikut.

**1. Wilayah**, di `.env`, sebelum mengisi data:

| Variabel | Isi | Contoh |
|---|---|---|
| `WILAYAH_PROVINSI` | Nama provinsi pada formulir ekspor | `"Provinsi Contoh"` |
| `WILAYAH_KODE` | Kode provinsi.kabupaten/kota, awalan nomor jembatan | `99.99` |
| `WILAYAH_KECAMATAN` | Nama kecamatan, dipisah koma | `"Contoh Kota,Contoh Selatan"` |
| `WILAYAH_PUSAT_PETA` | Titik awal peta: lintang,bujur | `"-2.5,118"` |
| `WILAYAH_ZOOM_PETA` | Zoom awal peta (1–18) | `12` |
| `WILAYAH_BATAS` | Opsional: batas koordinat wilayah | `"-2.6,117.9,-2.4,118.1"` |

**2. Identitas**: nama instansi, logo, alamat, dan footer laporan lewat menu **Pengaturan Instansi**.

**3. Data**: isi lewat formulir, atau unduh template di menu **Ekspor / Impor**, lengkapi di Excel, lalu impor. Jika sempat memakai data demo, buat ulang database dari `schema.sql` lebih dulu.

## Sebelum dibuka untuk umum

```bash
php artisan sijalan:periksa-keamanan
```

Perintah ini menunjukkan konfigurasi yang masih berbahaya dan cara memperbaikinya. Setelah itu, aktifkan verifikasi dua langkah di menu **Akun Saya**, lalu ikuti [panduan deployment](docs/DEPLOY.md). Perlindungan dan keterbatasannya dijelaskan di [SECURITY.md](SECURITY.md).

## Pengujian

```bash
php artisan test
npm run test:js
```

Setiap perubahan juga diuji di GitHub Actions: instalasi baru di MySQL, pembaruan dari versi sebelumnya, login dengan verifikasi dua langkah, hak akses database terbatas, dan kerentanan paket.

## Struktur proyek

```text
app/                 Controller, validasi, repositori, dan logika domain
config/wilayah.php   Konfigurasi wilayah kerja
database/sql/        Skema, migration, dan hak akses database
docs/                Panduan pengguna, deployment, dan backup
public/js/           Frontend (ES Modules, tanpa proses build)
resources/views/     Halaman utama dan laporan
tests/               Pengujian backend, frontend, dan HTTP
```

## Dokumentasi

[Panduan pengguna](docs/PANDUAN_PENGGUNA.md) · [Deployment](docs/DEPLOY.md) · [Migrasi database](docs/MIGRASI.md) · [Backup](docs/BACKUP.md) · [Pemeriksaan sistem](docs/STATUS_SISTEM.md) · [Uji impor Excel](docs/UJI_IMPOR.md) · [Catatan perubahan](CHANGELOG.md) · [Berkontribusi](CONTRIBUTING.md)

## Lisensi

Lisensi proyek ini belum ditetapkan. Sampai berkas `LICENSE` tersedia, minta izin pemilik repositori sebelum memakai atau menyebarkannya.
