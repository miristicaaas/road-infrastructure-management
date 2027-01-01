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
        // Dibatasi per akun DAN per IP, supaya orang lain tidak bisa mengunci akun hanya dengan sengaja salah login.
        $byUsername = $pdo->prepare(
            "SELECT COUNT(*) AS semua, COALESCE(SUM(ip = ?), 0) AS dari_ip_ini FROM login_attempts
             WHERE username = ? AND jenis = 'sandi' AND attempted_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)"
        );
        $byUsername->execute([$ip, $username]);
        $jumlah = $byUsername->fetch();
        if ((int) $jumlah['dari_ip_ini'] >= (int) config('sijalan.login_lock.per_username', 5)
            || (int) $jumlah['semua'] >= (int) config('sijalan.login_lock.per_akun', 50)) {
            return true;
        }

        $byIp = $pdo->prepare(
            'SELECT COUNT(*) FROM login_attempts
             WHERE ip = ? AND attempted_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)'
        );
        $byIp->execute([$ip]);

        return (int) $byIp->fetchColumn() >= (int) config('sijalan.login_lock.per_ip', 20);
    }

    /** Kode 2FA dibatasi per akun dari semua IP; hanya orang yang tahu kata sandi yang bisa mencapainya. */
    public function isCodeRateLimited(string $username): bool
    {
        $st = Database::pdo()->prepare(
            "SELECT COUNT(*) FROM login_attempts
             WHERE username = ? AND jenis = '2fa' AND attempted_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)"
        );
        $st->execute([$username]);

        return (int) $st->fetchColumn() >= (int) config('sijalan.login_lock.per_username', 5);
    }

    public function recordFailure(string $username, string $ip, string $jenis = 'sandi'): void
    {
        Database::pdo()->prepare(
            'INSERT INTO login_attempts (username, ip, jenis) VALUES (?, ?, ?)'
        )->execute([
            mb_substr($username, 0, 100, 'UTF-8'),
            mb_substr($ip, 0, 45, 'UTF-8'),
            $jenis,
        ]);
    }

    /** Dipanggil setelah login berhasil; catatan dari IP lain tetap dihitung. */
    public function clearAfterSuccess(string $username, string $ip): void
    {
        Database::pdo()->prepare(
            "DELETE FROM login_attempts WHERE username = ? AND (ip = ? OR jenis = '2fa')"
        )->execute([$username, $ip]);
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
