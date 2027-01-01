-- =============================================================================
-- Migration 005: Role Super Admin, kolom akun, dan perluasan audit_log
-- =============================================================================
-- Kompatibel dengan MySQL 8.0.16+ dan MariaDB 10.5+.
--
-- Jalankan SETELAH membuat backup:
--   mysqldump -u root -p sijalan_dev > backup_sebelum_005.sql
--
-- Instalasi baru dari schema.sql sudah memuat perubahan ini.
--
-- Pembatalan: database/sql/migrations/down/005_rollback.sql
-- =============================================================================

-- 1. Perluas kolom audit_log untuk aksi baru, role pelaku, dan hasil aktivitas.
ALTER TABLE audit_log
    MODIFY aksi    VARCHAR(40) NOT NULL,
    MODIFY entitas VARCHAR(40) NOT NULL,
    ADD COLUMN role  VARCHAR(20) NULL     DEFAULT NULL       AFTER username,
    ADD COLUMN hasil VARCHAR(20) NOT NULL DEFAULT 'berhasil' AFTER kunci,
    ADD INDEX idx_audit_log_user_id (user_id),
    ADD INDEX idx_audit_log_aksi    (aksi),
    ADD INDEX idx_audit_log_hasil   (hasil);

-- 2. Ubah users.role sementara menjadi VARCHAR(30) agar baris lama (termasuk 'Pegawai'
--    atau variasi penulisan lama seperti 'super_admin') tidak terpotong.
--    Tambahkan kolom manajemen akun dan penanda versi password.
ALTER TABLE users
    MODIFY role VARCHAR(30) NOT NULL DEFAULT 'Admin',
    ADD COLUMN password_version     INT UNSIGNED NOT NULL DEFAULT 1
        COMMENT 'Dinaikkan saat reset atau ganti password untuk membatalkan sesi lama'
        AFTER password_hash,
    ADD COLUMN must_change_password TINYINT(1)   NOT NULL DEFAULT 0
        COMMENT '1 berarti pengguna wajib mengganti password saat login berikutnya'
        AFTER password_version,
    ADD COLUMN last_login_at        DATETIME     NULL     DEFAULT NULL
        AFTER is_active,
    ADD COLUMN created_by           INT UNSIGNED NULL     DEFAULT NULL
        COMMENT 'ID pengguna pembuat akun, NULL bila dibuat lewat CLI'
        AFTER last_login_at,
    ADD COLUMN updated_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
        AFTER created_at,
    ADD INDEX idx_users_role       (role),
    ADD INDEX idx_users_updated_at (updated_at),
    ADD CONSTRAINT fk_users_created_by FOREIGN KEY (created_by)
        REFERENCES users (id) ON DELETE SET NULL;

-- 3. Normalisasi penulisan role lama (mis. 'super_admin' -> 'Super Admin', 'admin' -> 'Admin')
--    tanpa menghapus akun apa pun.
UPDATE users
    SET role = 'Super Admin'
    WHERE LOWER(REPLACE(TRIM(role), '_', ' ')) = 'super admin';

UPDATE users
    SET role = 'Admin'
    WHERE LOWER(TRIM(role)) = 'admin';
