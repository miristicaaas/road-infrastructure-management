<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use PDO;

final class LoginAttemptRepository
{
    public function isRateLimited(string $username, string $ip): bool
    {
        $pdo = Database::pdo();
        $byUsername = $pdo->prepare(
            'SELECT COUNT(*) FROM login_attempts
             WHERE username = ? AND attempted_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)'
        );
        $byUsername->execute([$username]);
        if ((int) $byUsername->fetchColumn() >= (int) config('sijalan.login_lock.per_username', 5)) {
            return true;
        }

        $byIp = $pdo->prepare(
            'SELECT COUNT(*) FROM login_attempts
             WHERE ip = ? AND attempted_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)'
        );
        $byIp->execute([$ip]);

        return (int) $byIp->fetchColumn() >= (int) config('sijalan.login_lock.per_ip', 20);
    }

    public function recordFailure(string $username, string $ip): void
    {
        Database::pdo()->prepare(
            'INSERT INTO login_attempts (username, ip) VALUES (?, ?)'
        )->execute([
            mb_substr($username, 0, 100, 'UTF-8'),
            mb_substr($ip, 0, 45, 'UTF-8'),
        ]);
    }

    public function clearForUsername(string $username): void
    {
        Database::pdo()->prepare(
            'DELETE FROM login_attempts WHERE username = ?'
        )->execute([$username]);
    }

    public function deleteOlderThan24Hours(): void
    {
        Database::pdo()->exec(
            'DELETE FROM login_attempts WHERE attempted_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)'
        );
    }

    /** Daftar percobaan login gagal dalam 24 jam terakhir untuk halaman Log Aktivitas. */
    public function recentLast24Hours(int $limit = 200): array
    {
        $limit = max(1, min(500, $limit));
        $st = Database::pdo()->prepare(
            'SELECT id, username, ip, attempted_at
             FROM login_attempts
             WHERE attempted_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
             ORDER BY attempted_at DESC, id DESC
             LIMIT ?'
        );
        $st->bindValue(1, $limit, PDO::PARAM_INT);
        $st->execute();

        return array_map(static function (array $row): array {
            $row['id'] = (int) $row['id'];

            return $row;
        }, $st->fetchAll());
    }
}
