# Panduan Migrasi Database & Sinkronisasi Tim (Laravel)

Dokumen ini menjadi rujukan setiap kali menarik pembaruan (`git pull`) atau memasang SI-JALAN di server baru, agar perubahan **database**, **`.env`**, **berkas unggahan**, dan **cache peramban** tersinkron tanpa kehilangan data.

> **Aturan Emas Tim**
> 1. **Jangan menjalankan ulang `database/sql/schema.sql`** pada database yang sudah berisi data. Berkas itu hanya untuk instalasi dari nol.
> 2. **Selalu buat backup (`mysqldump`)** sebelum menjalankan `php artisan sijalan:migrate-sql`.
> 3. **Jangan mengubah skema langsung di phpMyAdmin.** Setiap perubahan skema wajib berupa berkas di `database/sql/migrations/` beserta pasangan rollback di `database/sql/migrations/down/`.

## Dua jenis migration di proyek ini

| Jenis | Lokasi | Perintah | Isi |
|:--|:--|:--|:--|
| Migration SQL SI-JALAN | `database/sql/migrations/*.sql` | `php artisan sijalan:migrate-sql` | Seluruh tabel aplikasi (`users`, `ruas`, `jembatan`, `audit_log`, dst.), dicatat di tabel `schema_migrations`. |
| Migration Laravel | `database/migrations/*.php` | `php artisan migrate` | Hanya tabel pendukung framework: `sessions`, `cache`, `jobs`. **Tidak** membuat tabel `users`. |

---

## 1. Instalasi baru (database kosong)

```bat
composer install
copy .env.example .env
php artisan key:generate
:: Edit .env: DB_DATABASE=sijalan, DB_USERNAME, DB_PASSWORD

mysql -u root -p < database\sql\schema.sql
php artisan migrate --force
php artisan sijalan:create-admin superadmin "Nama Lengkap" --role="Super Admin"
```

*(Di XAMPP bawaan tanpa kata sandi root, hapus opsi `-p`.)*

> `schema.sql` sudah memuat migration `001`–`013`. Isinya hanya struktur tabel, tahun berjalan, dan identitas instansi contoh; tidak ada data jalan, jembatan, atau trotoar.
>
> Sesuaikan juga variabel `WILAYAH_*` di `.env` sebelum mengisi data.

Untuk server produksi, lanjutkan dengan hak akses database minimum (`database/sql/hak_akses_aplikasi.sql`) sesuai [DEPLOY.md](./DEPLOY.md).

## 2. Setelah `git pull` (database sudah ada)

```bat
git pull
composer install

:: Bandingkan .env dengan .env.example, tambahkan variabel baru bila ada.

:: Backup dulu (PowerShell: wajib pakai --result-file, jangan operator >)
mysqldump -u root -p sijalan --single-transaction --result-file=backup_sebelum_migrasi.sql

php artisan sijalan:migrate-sql --status
php artisan sijalan:migrate-sql
php artisan migrate
php artisan config:clear
```

`sijalan:migrate-sql --status` aman dijalankan kapan saja (tidak mengubah database). Status yang mungkin muncul: `[TERPASANG]`, `[TERDETEKSI]` (sudah ada di skema tetapi belum tercatat; akan dicatat otomatis), dan `[TERTUNDA]`.

### Server dengan hak akses database terbatas

Bila `hak_akses_aplikasi.sql` sudah diterapkan, akun `si_jalan_app` di `.env` tidak boleh mengubah struktur tabel, sehingga migration ditolak (`command denied`). Jalankan dengan akun `si_jalan_migrasi` hanya untuk jendela PowerShell itu, tanpa mengubah `.env`:

```powershell
php artisan optimize:clear
$env:DB_USERNAME = 'si_jalan_migrasi'
$env:DB_PASSWORD = 'KataSandiAkunMigrasi'
php artisan sijalan:migrate-sql
Remove-Item Env:DB_USERNAME, Env:DB_PASSWORD
php artisan optimize
```

`optimize:clear` di awal wajib, karena cache konfigurasi membuat akun sementara ini diabaikan. Bila migration menambah tabel baru, jalankan ulang `hak_akses_aplikasi.sql` dari versi yang sama.

### Segarkan cache peramban

Aplikasi memakai PWA (`public/service-worker.js`). Setelah kode frontend diperbarui, tekan **`Ctrl + Shift + R`**, lalu **Keluar** dan **Masuk** kembali.

## 3. Daftar migration SQL (`001` s.d. `013`)

| No | Berkas | Perubahan utama | Rollback (`database/sql/migrations/down/`) |
|:--:|:--|:--|:--|
| 001 | `001_login_attempts.sql` | Tabel `login_attempts` untuk pembatasan percobaan login | — |
| 002 | `002_audit_log.sql` | Tabel `audit_log` | — |
| 003 | `003_jembatan_tahunan.sql` | Tabel `jembatan_tahunan` & penyalinan awal data jembatan ke 2026 | — |
| 004 | `004_riwayat_trotoar.sql` | Dukungan objek `trotoar` pada `riwayat` | — |
| 005 | `005_roles_dan_akun.sql` | Perluasan `audit_log`; kolom `password_version`, `must_change_password`, `last_login_at`, `created_by`, `updated_at` pada `users` | `005_rollback.sql` |
| 006 | `006_ruas_tahunan.sql` | Tabel `tahun_inventaris` & `ruas_tahunan` | `006_rollback.sql` |
| 007 | `007_dokumen_trotoar.sql` | Dokumen untuk objek `trotoar` | `007_rollback.sql` |
| 008 | `008_pengaturan_instansi.sql` | Tabel `pengaturan_instansi` (identitas instansi & logo) | `008_rollback.sql` |
| 009 | `009_kunci_tahun_dan_kondisi_trotoar.sql` | Kunci tahun inventaris & kondisi trotoar | `009_rollback.sql` |
| 010 | `010_foto_pemeliharaan.sql` | Foto sebelum/sesudah pada pemeliharaan | `010_rollback.sql` |
| 011 | `011_galeri_foto_kegiatan.sql` | Tabel `riwayat_foto` (jumlah foto kegiatan tidak dibatasi) & kolom `mode_foto`; foto lama disalin otomatis | `011_rollback.sql` |
| 012 | `012_efek_kondisi_kegiatan.sql` | Kolom `efek_kondisi` pada `riwayat`: perubahan kondisi aset yang benar-benar dibuat tiap kegiatan. Data lama tidak diubah | `012_rollback.sql` |
| 013 | `013_verifikasi_dua_langkah.sql` | Kolom `totp_*` pada `users` untuk verifikasi dua langkah & kolom `jenis` pada `login_attempts` | `013_rollback.sql` |

## 4. Pembatalan (rollback)

Utamakan pemulihan dari backup `mysqldump`. Bila harus memakai skrip rollback, jalankan mundur dari nomor terbesar, lalu hapus barisnya dari `schema_migrations`:

```bat
mysql -u root -p sijalan < database\sql\migrations\down\010_rollback.sql
mysql -u root -p sijalan -e "DELETE FROM schema_migrations WHERE migration='010_foto_pemeliharaan.sql'"
```

*(Perhatian: skrip rollback menghapus tabel/kolom beserta datanya.)*

## 5. Pemecahan masalah

| Gejala | Penyebab | Solusi |
|:--|:--|:--|
| `Tabel inti belum ada` saat `sijalan:migrate-sql` | `schema.sql` belum diimpor | Ikuti bagian 1 |
| `php artisan migrate` gagal `Table 'users' already exists` | Memakai migration Laravel bawaan versi lama | `git pull` versi terbaru; migration Laravel tidak lagi membuat tabel `users` |
| `Access denied for user 'root'@'localhost'` pada `mysqldump` | `root` XAMPP tanpa kata sandi | Hapus opsi `-p` |
| `No connection could be made (2002)` | Layanan MySQL belum berjalan | Jalankan MySQL di XAMPP Control Panel |
| Dokumen/foto `Berkas tidak ditemukan di server` setelah restore | Berkas dipulihkan ke `storage/uploads` | Pindahkan ke `storage/app/uploads` |
| Menu Super Admin belum muncul | Cache service worker atau sesi lama | `Ctrl + Shift + R`, lalu keluar dan masuk lagi |

## 6. Aturan menambah migration baru

1. Beri nama berurutan, misalnya `database/sql/migrations/014_deskripsi_singkat.sql`, dan pasangannya `database/sql/migrations/down/014_rollback.sql`.
2. Gunakan sintaks yang kompatibel dengan **MySQL 8.0.16+** dan **MariaDB 10.5+** (hindari `DROP COLUMN IF EXISTS`; pakai `CREATE TABLE IF NOT EXISTS`).
3. Perbarui `database/sql/schema.sql`, tabel bagian 3 dokumen ini, dan `database/sql/hak_akses_aplikasi.sql` bila menambah tabel baru.
4. Naikkan `CACHE_NAME` di `public/service-worker.js` setiap kali mengubah berkas JS/CSS.
