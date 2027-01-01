-- =============================================================================
-- Rollback migration 005: roles_dan_akun
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.5+.
--
-- PERINGATAN:
--   - Kolom baru pada users dan audit_log beserta isinya akan dihapus.
--   - Akun Pegawai yang sudah dihapus oleh scripts/migrate-roles.php TIDAK dapat
--     dipulihkan oleh skrip ini; pulihkan dari backup mysqldump sebelum migration.
--   - Akun Super Admin diturunkan sementara menjadi Admin agar sesuai ENUM lama.
--
-- Cara menjalankan:
--   mysql -u root -p sijalan_dev < database/sql/migrations/down/005_rollback.sql
-- =============================================================================

-- 1. Turunkan Super Admin ke Admin terlebih dahulu agar penyempitan ENUM aman.
UPDATE users SET role = 'Admin' WHERE role = 'Super Admin';

-- 2. Hapus foreign key created_by sebelum menghapus kolomnya.
ALTER TABLE users
    DROP FOREIGN KEY fk_users_created_by;

-- 3. Hapus indeks tambahan, hapus kolom baru, dan kembalikan ENUM role lama.
ALTER TABLE users
    DROP INDEX idx_users_role,
    DROP INDEX idx_users_updated_at,
    DROP COLUMN updated_at,
    DROP COLUMN created_by,
    DROP COLUMN last_login_at,
    DROP COLUMN must_change_password,
    DROP COLUMN password_version,
    MODIFY role ENUM('Admin','Pegawai') NOT NULL DEFAULT 'Pegawai';

-- 4. Pangkas nilai aksi/entitas > 20 karakter (bila ada) agar aman di STRICT mode.
UPDATE audit_log
   SET aksi    = LEFT(aksi, 20),
       entitas = LEFT(entitas, 20)
 WHERE CHAR_LENGTH(aksi) > 20 OR CHAR_LENGTH(entitas) > 20;

-- 5. Kembalikan struktur audit_log ke kondisi migration 002.
ALTER TABLE audit_log
    DROP INDEX idx_audit_log_user_id,
    DROP INDEX idx_audit_log_aksi,
    DROP INDEX idx_audit_log_hasil,
    DROP COLUMN hasil,
    DROP COLUMN role,
    MODIFY aksi    VARCHAR(20) NOT NULL,
    MODIFY entitas VARCHAR(20) NOT NULL;

-- 6. Hapus catatan migration 005 agar migrate.php dapat menjalankannya ulang bila perlu.
DELETE FROM schema_migrations WHERE migration = '005_roles_dan_akun.sql';
