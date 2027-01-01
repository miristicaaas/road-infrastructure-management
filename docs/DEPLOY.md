# Panduan Deployment SI-JALAN (Laravel 12)

## Persyaratan versi minimum

- **PHP 8.2+** (disarankan 8.3/8.4) dengan ekstensi `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `tokenizer`, `xml`, `ctype`, `curl`, `bcmath`.
- **MySQL 8.0.16+** atau **MariaDB 10.5+** (diperlukan untuk constraint `CHECK` dan tipe `JSON`).
- Composer 2.

## Instalasi di server

```sh
composer install --no-dev --optimize-autoloader
cp .env.example .env          # lalu sesuaikan, lihat bagian Konfigurasi
php artisan key:generate
```

Siapkan database (instalasi baru atau pembaruan) sesuai [MIGRASI.md](./MIGRASI.md), ganti setiap `GANTI_KATA_SANDI_...` di `hak_akses_aplikasi.sql` (berkas ini sengaja gagal selama belum diganti), lalu terapkan hak akses database minimum (aman dijalankan ulang):

```sh
mysql -u root -p < database/sql/hak_akses_aplikasi.sql
```

Setelah `.env` final, aktifkan cache konfigurasi dan route:

```sh
php artisan config:cache
php artisan route:cache
```

Terakhir, periksa konfigurasinya. Perintah ini gagal bila masih ada yang berbahaya:

```sh
php artisan sijalan:periksa-keamanan
```

Ulangi `config:cache` dan `route:cache` setiap kali `.env` atau kode diperbarui.

## Konfigurasi `.env` produksi

| Variabel | Nilai produksi | Keterangan |
|:--|:--|:--|
| `APP_ENV` | `production` | Cookie sesi otomatis `Secure` (wajib HTTPS). |
| `APP_DEBUG` | `false` | Jangan pernah `true` di produksi. |
| `APP_URL` | `https://alamat-resmi` | Alamat resmi aplikasi. |
| `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | `sijalan`, `si_jalan_app`, kata sandi kuat | Jangan memakai `root`. |
| `LOG_LEVEL` | `warning` | Log di `storage/logs/`. Pertimbangkan `LOG_STACK=daily` agar log berotasi. |
| `SESSION_LIFETIME` | `30` | Batas sesi (menit); aplikasi juga memutus sesi setelah 30 menit tanpa aktivitas. |
| `SESSION_SAME_SITE` | `strict` | |
| `TRUSTED_PROXIES` | IP/CIDR proxy, mis. `10.0.0.5` | Hanya bila berada di belakang reverse proxy. Lihat bawah. |
| `RATE_LIMIT_PUBLIK_PER_MENIT` | `60` | Batas permintaan identitas & logo instansi (halaman login) per IP. |
| `RATE_LIMIT_LOGIN_PER_MENIT` | `30` | Batas permintaan login per IP. |
| `LOGIN_MAX_GAGAL_PER_USERNAME` | `5` | Satu IP ditolak masuk ke akun itu selama 15 menit setelah 5 kali salah. Berlaku juga untuk kode verifikasi dua langkah. |
| `LOGIN_MAX_GAGAL_PER_AKUN` | `50` | Batas salah login ke satu akun dari semua IP dalam 15 menit. |
| `LOGIN_MAX_GAGAL_PER_IP` | `20` | Dibuat lebih longgar karena satu kantor biasanya berbagi satu IP (NAT). |
| `IMPORT_MAX_ROWS` | `2000` | Batas baris sekali impor Excel/CSV. |

Simpan `.env` di root proyek, di luar `public/`; jangan di-commit dan jangan sajikan melalui web server.

## Web server dan HTTPS

- Arahkan `DocumentRoot` (Apache) atau `root` (Nginx) ke folder **`public/`**, bukan ke root proyek. Folder `app/`, `config/`, `database/`, `storage/`, `vendor/`, dan berkas `.env` tidak boleh dapat diakses dari web.
- HTTPS wajib di server produksi. Pasang sertifikat TLS yang valid dan alihkan HTTP ke HTTPS. HSTS sebaiknya diaktifkan di web server/proxy setelah HTTPS stabil, misalnya `Strict-Transport-Security: max-age=31536000`.
- **Reverse proxy:** bila aplikasi berada di belakang Nginx/Apache proxy/load balancer, isi `TRUSTED_PROXIES` dengan IP proxy tersebut (contoh `TRUSTED_PROXIES=10.0.0.5`). Tanpa ini, semua pengguna terlihat memakai IP proxy, sehingga log audit mencatat IP yang salah dan batas login per IP dapat mengunci semua pegawai sekaligus. Jangan mengisi `TRUSTED_PROXIES` bila tidak ada proxy, karena klien bisa memalsukan header `X-Forwarded-For`. Pengaturan lama `TRUST_PROXY=1` masih didukung dan berarti "percayai proxy yang terhubung langsung".

## Izin filesystem

- Akun proses PHP hanya perlu hak tulis pada `storage/` (termasuk `storage/app/uploads/`) dan `bootstrap/cache/`; kode aplikasi cukup hak baca. Hindari izin global seperti `777`.
- Atur batas unggahan PHP agar sesuai batas aplikasi (dokumen 15 MB):

  ```ini
  upload_max_filesize = 16M
  post_max_size = 20M
  ```

## Keamanan database dan jejak audit

`database/sql/hak_akses_aplikasi.sql` membuat tiga akun:

- `si_jalan_app` untuk aplikasi: hanya operasi data (DML), **tanpa** hak `UPDATE`/`DELETE` pada tabel `audit_log`, sehingga jejak audit tidak dapat diubah atau dihapus melalui aplikasi.
- `si_jalan_migrasi` untuk menjalankan migration (DDL) saat pembaruan versi.
- `si_jalan_backup` untuk `mysqldump`.

Bila `.env` memakai driver `database` untuk sesi, cache, atau antrian, aktifkan juga bagian "Tabel pendukung Laravel" di akhir berkas tersebut.

Jangan commit berkas tersebut setelah diisi kata sandi. Simpan juga salinan log (`storage/logs`) dan backup database di lokasi terpisah sesuai [BACKUP.md](./BACKUP.md).

## Hak akses aplikasi

Pembatasan akses dipasang di tingkat route (`routes/api.php`, middleware `akses`):

- `akses`: wajib login.
- `akses:admin`: Admin atau Super Admin (menambah/mengubah/menghapus data, impor).
- `akses:superadmin`: khusus Super Admin (manajemen pengguna, pengaturan instansi, kunci tahun, **hapus data tahun**, log login gagal).

Pengujian `tests/Feature/RouteAccessTest.php` gagal bila ada endpoint baru tanpa middleware tersebut.

Lihat [panduan backup dan pemulihan](./BACKUP.md) untuk penjadwalan backup database serta `storage/app/uploads`.
