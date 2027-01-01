-- =============================================================================
-- Hak akses database SI-JALAN dengan prinsip hak minimum (least privilege)
-- =============================================================================
-- Jalankan sebagai root/DBA SETELAH seluruh tabel ada (schema.sql atau impor hasil mysqldump):
--
--   mysql -u root -p < database/sql/hak_akses_aplikasi.sql
--
-- Aman dijalankan ulang: akun dan kata sandi yang sudah ada tidak berubah, hanya
-- haknya yang disetel ulang. Pakai juga untuk memperketat instalasi lama; isi kata
-- sandi aplikasi SAMA dengan DB_PASSWORD di .env, karena akun untuk host yang belum
-- ada akan dibuat dengan kata sandi tersebut.
--
-- Hasil:
--   si_jalan_app      akun yang dipakai aplikasi (.env DB_USERNAME). Hanya DML,
--                     TANPA hak UPDATE/DELETE pada audit_log sehingga jejak audit
--                     tidak dapat diubah atau dihapus melalui aplikasi.
--   si_jalan_migrasi  akun khusus menjalankan migration (DDL) saat pembaruan versi
--                     (cara pakai: docs/MIGRASI.md bagian 2).
--   si_jalan_backup   akun khusus mysqldump (lihat docs/BACKUP.md).
--
-- Tiap akun dibuat untuk 'localhost' dan '127.0.0.1' karena server yang memakai
-- skip-name-resolve menganggap keduanya berbeda.
--
-- GANTI setiap GANTI_KATA_SANDI_... di bawah dengan kata sandi kuat di dalam tanda kutip
-- (mis. IDENTIFIED BY 'kata-sandi-anda'). Selama belum diganti, berkas ini sengaja gagal
-- dijalankan. Jangan commit berkas yang sudah berisi kata sandi, dan
-- sesuaikan host bila aplikasi dan database berada di server berbeda.
-- =============================================================================

CREATE USER IF NOT EXISTS 'si_jalan_app'@'localhost' IDENTIFIED BY GANTI_KATA_SANDI_APLIKASI;
CREATE USER IF NOT EXISTS 'si_jalan_app'@'127.0.0.1' IDENTIFIED BY GANTI_KATA_SANDI_APLIKASI;
CREATE USER IF NOT EXISTS 'si_jalan_migrasi'@'localhost' IDENTIFIED BY GANTI_KATA_SANDI_MIGRASI;
CREATE USER IF NOT EXISTS 'si_jalan_migrasi'@'127.0.0.1' IDENTIFIED BY GANTI_KATA_SANDI_MIGRASI;
CREATE USER IF NOT EXISTS 'si_jalan_backup'@'localhost' IDENTIFIED BY GANTI_KATA_SANDI_BACKUP;
CREATE USER IF NOT EXISTS 'si_jalan_backup'@'127.0.0.1' IDENTIFIED BY GANTI_KATA_SANDI_BACKUP;

-- Bersihkan hak lama (mis. CREATE/ALTER/DROP atau GRANT ALL dari instalasi awal).
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'si_jalan_app'@'localhost';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'si_jalan_app'@'127.0.0.1';

-- Tabel data aplikasi: baca & ubah data.
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.users TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.login_attempts TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.tahun_inventaris TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.ruas TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.ruas_tahunan TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.jembatan TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.jembatan_tahunan TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.trotoar TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.riwayat TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.riwayat_foto TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.dokumen TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.pengaturan_instansi TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';

-- Jejak audit: hanya boleh ditambah dan dibaca.
GRANT SELECT, INSERT ON sijalan.audit_log TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';

-- Penanda versi skema: cukup dibaca oleh aplikasi.
GRANT SELECT ON sijalan.schema_migrations TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';

-- Akun migrasi (DDL) dan akun backup.
GRANT ALL PRIVILEGES ON sijalan.* TO 'si_jalan_migrasi'@'localhost', 'si_jalan_migrasi'@'127.0.0.1';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES, EVENT ON sijalan.* TO 'si_jalan_backup'@'localhost', 'si_jalan_backup'@'127.0.0.1';

-- Tabel pendukung Laravel. Tidak dipakai pada konfigurasi bawaan SI-JALAN (sesi dan
-- cache berupa berkas, tanpa antrian). Hapus tanda "--" hanya bila .env memakai
-- SESSION_DRIVER, CACHE_STORE, atau antrian "database" dan `php artisan migrate`
-- sudah dijalankan; tanpa tabelnya, perintah di bawah gagal.
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.sessions TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.cache TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.cache_locks TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.jobs TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.job_batches TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sijalan.failed_jobs TO 'si_jalan_app'@'localhost', 'si_jalan_app'@'127.0.0.1';

FLUSH PRIVILEGES;
