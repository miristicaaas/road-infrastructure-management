<?php

declare(strict_types=1);

namespace App;

use App\Repository\AuditLogRepository;

final class AuditLog
{
    /** Kata kunci yang tidak boleh pernah tersimpan di kolom sebelum/sesudah audit_log. */
    private const SENSITIVE_KEYS = [
        'password',
        'password_hash',
        'current_password',
        'new_password',
        'confirm_password',
        'temporary_password',
        'csrf',
        'csrf_token',
        'token',
        'session_id',
        'phpsessid',
    ];

    public static function record(
        string $action,
        string $entity,
        string $key,
        ?array $before = null,
        ?array $after = null,
        string $result = 'berhasil',
        ?array $actor = null,
    ): void {
        try {
            $user = $actor ?? Auth::user();
            if ($user === null || ! isset($user['id'])) {
                error_log('Audit log tidak ditulis karena pengguna tidak tersedia.');

                return;
            }

            self::write(
                (int) $user['id'],
                (string) ($user['username'] ?? ''),
                isset($user['role']) ? (string) $user['role'] : null,
                $action,
                $entity,
                $key,
                $result,
                $before,
                $after,
            );
        } catch (\Throwable $e) {
            error_log('Gagal menyimpan audit log: '.$e->getMessage());
        }
    }

    public static function recordWithoutSession(
        string $username,
        ?string $role,
        string $action,
        string $entity,
        string $key,
        string $result = 'gagal',
        ?array $before = null,
        ?array $after = null,
        ?int $userId = null,
    ): void {
        try {
            self::write(
                $userId,
                $username,
                $role,
                $action,
                $entity,
                $key,
                $result,
                $before,
                $after,
            );
        } catch (\Throwable $e) {
            error_log('Gagal menyimpan audit log: '.$e->getMessage());
        }
    }

    /** Menghapus seluruh nilai sensitif (password, token CSRF, ID sesi) secara rekursif. */
    public static function sanitize(?array $data): ?array
    {
        if ($data === null) {
            return null;
        }
        $clean = [];
        foreach ($data as $k => $v) {
            $keyName = strtolower((string) $k);
            if (self::isSensitiveKey($keyName)) {
                continue;
            }
            if (is_array($v)) {
                $clean[$k] = self::sanitize($v);
            } else {
                $clean[$k] = $v;
            }
        }

        return $clean;
    }

    private static function isSensitiveKey(string $lowerKey): bool
    {
        foreach (self::SENSITIVE_KEYS as $word) {
            if ($lowerKey === $word || str_contains($lowerKey, 'password') || str_contains($lowerKey, 'csrf')) {
                return true;
            }
        }

        return false;
    }

    private static function write(
        ?int $userId,
        string $username,
        ?string $role,
        string $action,
        string $entity,
        string $key,
        string $result,
        ?array $before,
        ?array $after,
    ): void {
        $ip = substr(Http::clientIp(), 0, 45);
        (new AuditLogRepository)->record(
            $userId,
            mb_substr($username, 0, 100, 'UTF-8'),
            $role !== null ? mb_substr($role, 0, 20, 'UTF-8') : null,
            mb_substr($action, 0, 40, 'UTF-8'),
            mb_substr($entity, 0, 40, 'UTF-8'),
            mb_substr($key, 0, 60, 'UTF-8'),
            mb_substr($result, 0, 20, 'UTF-8'),
            self::sanitize($before),
            self::sanitize($after),
            $ip,
        );
    }
}
