# Sistem Infrastruktur Jalan

Aplikasi web untuk mengelola data **jalan, jembatan, dan trotoar**, lengkap dengan peta, kegiatan pemeliharaan, dokumen, dan laporan PDF. Dibangun dengan **Laravel 12** dan JavaScript (ES Modules) tanpa framework frontend.

Repositori ini **tidak berisi data jalan, jembatan, atau trotoar**. Nama instansi, kecamatan, dan kode wilayah bawaannya hanya contoh, sehingga bisa disesuaikan untuk kabupaten/kota mana pun.

![Halaman login](docs/gambar/login.png)

| Dashboard | Formulir ruas jalan |
|---|---|
| ![Dashboard tanpa data](docs/gambar/dashboard.png) | ![Formulir ruas jalan](docs/gambar/formulir-ruas.png) |

## Fitur

- **Inventaris tahunan**: ruas jalan, jembatan, dan trotoar dicatat per tahun, dan tahun yang sudah selesai bisa dikunci.
- **Dashboard**: ringkasan kondisi, sebaran per kecamatan, dan perbandingan antartahun.
- **Peta**: lokasi ruas dan jembatan menurut kondisinya (Leaflet).
- **Kegiatan**: riwayat pemeliharaan dengan foto sebelum/sesudah dan laporan siap cetak.
- **Dokumen**: unggah, cari, dan buka PDF, gambar, Word, atau Excel di dalam aplikasi.
- **Impor & ekspor Excel**: mengenali susunan kolom yang berbeda-beda, menampilkan pratinjau, dan melaporkan baris yang salah.
- **Hak akses & log aktivitas**: peran Admin dan Super Admin, pembatasan percobaan login, dan jejak perubahan data.

## Teknologi

| Bagian | Alat |
|---|---|
| Backend | PHP 8.2+, Laravel 12 |
| Frontend | JavaScript ES Modules, CSS, Leaflet, PWA |
| Database | MySQL 8.0.16+ atau MariaDB 10.5+ |
| Pengujian | PHPUnit, Node.js test runner |

## Instalasi

Siapkan PHP 8.2+, Composer, serta MySQL/MariaDB (misalnya lewat XAMPP).

```bash
git clone https://github.com/miristicaaas/road-infrastructure-management.git
cd road-infrastructure-management
composer install
cp .env.example .env
php artisan key:generate
```

Buat database `sijalan` beserta tabelnya:

```bash
mysql -u root -p < database/sql/schema.sql
```

Isi `DB_USERNAME` dan `DB_PASSWORD` di `.env`, lalu sesuaikan wilayahnya seperti di bawah. Setelah itu:

```bash
php artisan migrate --force
php artisan sijalan:create-admin superadmin "Nama Lengkap" --role="Super Admin"
php artisan serve
```

Buka `http://127.0.0.1:8000` dan masuk dengan akun yang baru dibuat. Di Windows, jalankan perintah `mysql` lewat Command Prompt karena PowerShell tidak mendukung tanda `<`.

## Menyesuaikan untuk daerah Anda

**1. Wilayah**, di `.env`. Lakukan sebelum mengisi data:

| Variabel | Isi | Contoh |
|---|---|---|
| `WILAYAH_PROVINSI` | Nama provinsi pada formulir ekspor | `"Provinsi Contoh"` |
| `WILAYAH_KODE` | Kode provinsi.kabupaten/kota, awalan nomor jembatan | `99.99` |
| `WILAYAH_KECAMATAN` | Nama kecamatan, dipisah koma | `"Contoh Kota,Contoh Selatan"` |
| `WILAYAH_PUSAT_PETA` | Titik awal peta: lintang,bujur | `"-2.5,118"` |
| `WILAYAH_ZOOM_PETA` | Zoom awal peta (1–18) | `12` |
| `WILAYAH_BATAS` | Opsional: batas koordinat wilayah | `"-2.6,117.9,-2.4,118.1"` |

Jika konfigurasi sudah di-cache, jalankan `php artisan config:clear` setelah mengubah `.env`.

**2. Identitas instansi**: nama, logo, alamat, dan footer laporan diubah lewat menu **Pengaturan Instansi**.

**3. Data**: isi lewat formulir, atau unduh template di menu **Ekspor / Impor**, lengkapi di Excel, lalu impor.

## Pengujian

```bash
php artisan test
npm run test:js
```

`npm run test:js` hanya memerlukan Node.js, tanpa `npm install`.

## Struktur proyek

```text
app/                 Controller, validasi, repositori, dan logika domain
config/wilayah.php   Konfigurasi wilayah kerja
database/sql/        Skema dan migration database
docs/                Panduan pengguna, deployment, dan backup
public/js/           Frontend
resources/views/     Halaman utama dan laporan
tests/               Pengujian backend dan frontend
```

## Dokumentasi

- [Panduan pengguna](docs/PANDUAN_PENGGUNA.md)
- [Deployment](docs/DEPLOY.md)
- [Migrasi database](docs/MIGRASI.md)
- [Backup dan pemulihan](docs/BACKUP.md)
- [Pemeriksaan sistem](docs/STATUS_SISTEM.md)
- [Uji impor Excel](docs/UJI_IMPOR.md)

## Keamanan

Jangan commit `.env`, hasil backup database, atau isi `storage/app/uploads`. Sebelum dipakai di server, ikuti [panduan deployment](docs/DEPLOY.md) untuk HTTPS dan akun database berhak terbatas.
