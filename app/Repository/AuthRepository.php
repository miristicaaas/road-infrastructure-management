<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;

final class AuthRepository
{
    public function findById(int $id): ?array
    {
        $st = Database::pdo()->prepare(
            'SELECT id, username, full_name, role, is_active, password_version, must_change_password
             FROM users WHERE id = ?'
        );
        $st->execute([$id]);
        $row = $st->fetch();

        return $row ?: null;
    }

    public function findByUsernameForLogin(string $username): ?array
    {
        $st = Database::pdo()->prepare(
            'SELECT id, username, full_name, role, is_active, password_hash, password_version, must_change_password
             FROM users WHERE username = ?'
        );
        $st->execute([$username]);
        $row = $st->fetch();

        return $row ?: null;
    }

    public function touchLastLogin(int $id): void
    {
        Database::pdo()->prepare(
            'UPDATE users SET last_login_at = NOW() WHERE id = ?'
        )->execute([$id]);
    }
}
