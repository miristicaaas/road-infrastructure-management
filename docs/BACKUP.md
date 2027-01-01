# Panduan Backup dan Pemulihan SI-JALAN

> Pencadangan dan pemulihan dilakukan lewat terminal. Untuk pemeriksaan server & database, lihat [STATUS_SISTEM.md](./STATUS_SISTEM.md).

Cadangkan database `sijalan` dan berkas di `storage/app/uploads` bersama-sama.

> **Penting (versi Laravel):** seluruh dokumen, foto pemeliharaan, dan logo instansi disimpan di **`storage/app/uploads`** (lihat `config/sijalan.php`, kunci `upload_dir`).

Simpan juga `APP_KEY` dari `.env` secara aman. Tanpa kunci yang sama, verifikasi dua langkah pada database hasil pemulihan tidak dapat dibaca dan harus dimatikan dengan `php artisan sijalan:matikan-2fa <username>`.

Simpan salinan di lokasi terpisah dari server aplikasi, lindungi dengan enkripsi, dan jangan memasukkan kredensial database ke skrip yang dapat dibaca pengguna lain.

## Backup & Restore Cepat (XAMPP Windows / Lokal Tim)

Untuk keperluan pengembangan atau sebelum menjalankan migrasi:

1. **Backup database ke `.sql`:**
   ```bat
   C:\xampp\mysql\bin\mysqldump.exe -u root sijalan --single-transaction --routines --triggers --result-file="backup-sijalan.sql"
   ```
   *(Tambahkan `-p` bila user MySQL memakai kata sandi.)*
2. **Cadangkan folder `storage\app\uploads`:** salin atau kompres folder `storage\app\uploads` bersama berkas `.sql` di atas.
3. **Restore database dari `.sql`:**
   ```bat
   C:\xampp\mysql\bin\mysql.exe -u root sijalan < "backup-sijalan.sql"
   ```
   Lalu kembalikan isi folder `storage\app\uploads` dari salinan pada titik backup yang sama.

## Database dan berkas kredensial

Gunakan akun backup terpisah dari akun aplikasi (`si_jalan_backup`, dibuat oleh `database/sql/hak_akses_aplikasi.sql`). Simpan kredensial dalam file opsi MySQL yang hanya dapat dibaca akun penjadwal. Contoh isi:

```ini
[client]
host=127.0.0.1
user=si_jalan_backup
password=GantiDenganKataSandiKuat
```

Di Windows, batasi akses file opsi:

```bat
icacls C:\SI-JALAN-backup\backup.cnf /inheritance:r
icacls C:\SI-JALAN-backup\backup.cnf /grant:r "%USERNAME%:R"
```

Di Linux, letakkan file misalnya di `/root/.si-jalan-backup.cnf` dan jalankan `chmod 600 /root/.si-jalan-backup.cnf`.

## Windows Task Scheduler

Buat skrip PowerShell, misalnya `C:\SI-JALAN-backup\backup.ps1`, dan sesuaikan lokasi proyek, executable `mysqldump`, serta folder backup:

```powershell
$ErrorActionPreference = 'Stop'
$project = 'C:\inetpub\si-jalan'
$backup = 'C:\SI-JALAN-backup\hasil'
$mysqldump = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe'
$options = 'C:\SI-JALAN-backup\backup.cnf'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

New-Item -ItemType Directory -Force -Path $backup | Out-Null
$dump = Join-Path $backup "sijalan-$stamp.sql"
$uploads = Join-Path $backup "uploads-$stamp.zip"

$result = Start-Process -FilePath $mysqldump -ArgumentList @(
    "--defaults-extra-file=$options", '--single-transaction', '--quick', '--no-tablespaces',
    '--routines', '--triggers', 'sijalan', "--result-file=$dump"
) -Wait -PassThru -NoNewWindow
if ($result.ExitCode -ne 0) { throw "mysqldump gagal dengan kode $($result.ExitCode)." }

$uploadDir = Join-Path $project 'storage\app\uploads'
if (-not (Test-Path $uploadDir)) { throw "Folder unggahan tidak ditemukan: $uploadDir" }
Compress-Archive -Path $uploadDir -DestinationPath $uploads
```

Di **Task Scheduler**, buat tugas harian (misalnya pukul 02.00), pilih **Run whether user is logged on or not**, lalu atur:

- **Program/script:** `powershell.exe`
- **Arguments:** `-NoProfile -ExecutionPolicy Bypass -File "C:\SI-JALAN-backup\backup.ps1"`
- **Start in:** `C:\SI-JALAN-backup`

Pastikan akun tugas dapat membaca file opsi dan `storage\app\uploads`, serta menulis ke folder backup. Periksa riwayat tugas dan pastikan file dump serta ZIP baru dibuat setiap jadwal.

## Linux cron

Simpan skrip berikut sebagai `/usr/local/sbin/si-jalan-backup`, ubah `PROJECT_ROOT` dan `BACKUP_DIR`, lalu beri hak eksekusi dengan `chmod 750 /usr/local/sbin/si-jalan-backup`.

```sh
#!/bin/sh
set -eu

PROJECT_ROOT=/var/www/si-jalan
BACKUP_DIR=/var/backups/si-jalan
OPTIONS=/root/.si-jalan-backup.cnf
STAMP=$(date +%Y%m%d-%H%M%S)

mkdir -p "$BACKUP_DIR"
mysqldump --defaults-extra-file="$OPTIONS" --single-transaction --quick --no-tablespaces \
  --routines --triggers --result-file="$BACKUP_DIR/sijalan-$STAMP.sql" sijalan
tar -czf "$BACKUP_DIR/uploads-$STAMP.tar.gz" -C "$PROJECT_ROOT/storage/app" uploads
```

Jalankan setiap hari pukul 02.00 dengan `crontab -e`:

```cron
0 2 * * * /usr/local/sbin/si-jalan-backup >> /var/log/si-jalan-backup.log 2>&1
```

Uji skrip manual dengan akun yang sama dengan cron sebelum mengaktifkan jadwal, lalu pastikan arsip unggahan benar-benar berisi berkas:

```sh
tar -tzf "$(ls -t /var/backups/si-jalan/uploads-*.tar.gz | head -n 1)" | head
```

## Retensi

Sebagai kebijakan awal, simpan 14 backup harian, 8 backup mingguan, dan 12 backup bulanan; sesuaikan dengan kapasitas serta kebutuhan pemulihan. Terapkan penghapusan otomatis hanya setelah memastikan salinan baru sukses dan tervalidasi. Simpan setidaknya satu salinan terenkripsi di lokasi terpisah/off-site dan pantau kegagalan tugas. Lindungi backup karena berisi data aplikasi dan unggahan.

## Uji pemulihan

Lakukan uji berkala pada server atau database sementara, bukan langsung pada database produksi:

1. Pilih pasangan dump database dan arsip `storage/app/uploads` dari waktu backup yang sama, lalu verifikasi ukuran dan integritas arsip.
2. Buat database uji kosong, misalnya `sijalan_restore_test`, lalu impor dump dengan akun pemulihan yang berwenang:

   ```sh
   mysql -u si_jalan_restore -p sijalan_restore_test < sijalan-YYYYMMDD-HHMMSS.sql
   ```

3. Ekstrak arsip unggahan ke direktori `storage/app/uploads` uji. Pastikan nama dan jumlah berkas dapat dibaca.
4. Jalankan aplikasi uji dengan konfigurasi database sementara. Periksa login, daftar data, dokumen, dan buka satu berkas unggahan melalui API.
5. Catat durasi dan hasil pemulihan. Hapus database dan file uji setelah verifikasi; jangan menimpa data produksi selama latihan.
