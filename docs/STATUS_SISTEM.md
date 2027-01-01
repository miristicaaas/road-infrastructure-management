# Panduan Status Sistem & Pemeriksaan Teknis SI-JALAN (Laravel)

Menu **Status Sistem** dan **Backup & Restore** sengaja tidak tersedia di antarmuka web. Pemeriksaan server, database, migration, dan pencadangan dilakukan melalui terminal oleh pengembang atau administrator server. Contoh Windows memakai XAMPP (`C:\xampp\php\php.exe`); bila `php` sudah ada di PATH cukup tulis `php`.

---

## 1. Lingkungan PHP & ekstensi

- **PHP 8.2+** (disarankan 8.3/8.4).
- Ekstensi wajib: `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `tokenizer`, `xml`, `ctype`, `curl`, `bcmath`.
- Batas unggahan pada `php.ini` (dokumen maks. 15 MB):
  ```ini
  upload_max_filesize = 16M
  post_max_size = 20M
  ```

```sh
php -v
php -m
php -i | grep -E "Loaded Configuration File|upload_max_filesize|post_max_size"
php artisan about
```

`php artisan about` merangkum versi Laravel/PHP, environment, status debug, driver cache/sesi/log, dan status cache konfigurasi.

---

## 2. Konfigurasi `.env`

`.env` berada di root proyek (sejajar `public/`, bukan di dalamnya) dan tidak boleh di-commit.

| Variabel | Fungsi | Nilai aman di produksi |
|:--|:--|:--|
| `APP_ENV` | Mode aplikasi | `production` |
| `APP_DEBUG` | Menampilkan detail error | `false` (wajib) |
| `APP_KEY` | Kunci enkripsi sesi/cookie | Terisi (`php artisan key:generate`) |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE` | Koneksi MySQL/MariaDB | Sesuai server, mis. `sijalan` |
| `DB_USERNAME`, `DB_PASSWORD` | Akun database aplikasi | `si_jalan_app` berhak terbatas, bukan `root` |
| `TRUSTED_PROXIES` | IP reverse proxy tepercaya | Kosong bila tanpa proxy |
| `IMPORT_MAX_ROWS` | Batas baris sekali impor Excel | `2000` |

Daftar lengkap ada di [DEPLOY.md](./DEPLOY.md). Setelah mengubah `.env` di server yang memakai cache konfigurasi, jalankan `php artisan config:cache`.

---

## 3. Status migration database

```sh
php artisan sijalan:migrate-sql --status   # migration SQL SI-JALAN (database/sql/migrations)
php artisan migrate:status                 # migration Laravel (sessions, cache, jobs)
```

Bila ada yang berstatus `[TERTUNDA]`, **backup database terlebih dahulu**, lalu jalankan `php artisan sijalan:migrate-sql` (lihat [MIGRASI.md](./MIGRASI.md)).

---

## 4. Versi database & jumlah data tabel inti

Aplikasi memerlukan **MySQL 8.0.16+** atau **MariaDB 10.5+**. Tabel inti: `users`, `tahun_inventaris`, `ruas`, `ruas_tahunan`, `jembatan`, `jembatan_tahunan`, `trotoar`, `riwayat`, `dokumen`, `audit_log`, `login_attempts`, `pengaturan_instansi`, `schema_migrations`.

```sh
mysql -u root -p sijalan -e "SELECT VERSION() AS db_version, DATABASE() AS db_name;"
php artisan db:table audit_log
php artisan tinker --execute="foreach (['users','tahun_inventaris','ruas','ruas_tahunan','jembatan','jembatan_tahunan','trotoar','riwayat','dokumen','audit_log','login_attempts','pengaturan_instansi'] as \$t) { echo str_pad(\$t, 22).': '.DB::table(\$t)->count().PHP_EOL; }"
```

---

## 5. Penyimpanan berkas (`storage/app/uploads/`)

Seluruh dokumen, foto kegiatan, dan logo instansi disimpan di `storage/app/uploads/` (di luar folder publik; hanya dapat dibuka lewat API setelah login). Proses web server harus memiliki hak tulis pada folder ini.

```powershell
Get-ChildItem .\storage\app\uploads -File | Measure-Object -Property Length -Sum | Select-Object Count, @{N='TotalMB';E={[math]::Round($_.Sum/1MB, 2)}}
```

```sh
du -sh storage/app/uploads && find storage/app/uploads -maxdepth 1 -type f | wc -l
```

---

## 6. Log aplikasi

- Log error Laravel: `storage/logs/laravel.log` (atau berkas harian bila `LOG_STACK=daily`).
- Jejak aktivitas pengguna: tabel `audit_log` (menu **Log Aktivitas**). Akun aplikasi `si_jalan_app` hanya boleh menambah dan membaca tabel ini.

```sh
php artisan pail            # pantau log secara langsung (lingkungan pengembangan)
tail -n 100 storage/logs/laravel.log
```

---

## 7. Pengujian & pemeriksaan keamanan dependensi

```sh
php artisan test     # seluruh tes PHPUnit, termasuk RouteAccessTest (hak akses setiap endpoint)
composer audit       # memeriksa kerentanan keamanan pada paket Composer
vendor/bin/pint --test   # memeriksa gaya penulisan kode
php artisan route:list --path=api
```

Jalankan `composer audit` secara berkala (misalnya bulanan) dan perbarui paket dengan `composer update` bila ada kerentanan.

---

## 8. Referensi lanjutan

- Backup & pemulihan: [BACKUP.md](./BACKUP.md)
- Alur update & migrasi: [MIGRASI.md](./MIGRASI.md)
- Konfigurasi server, HTTPS, & hak akses database: [DEPLOY.md](./DEPLOY.md)
