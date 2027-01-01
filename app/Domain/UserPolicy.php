<?php

declare(strict_types=1);

namespace App\Domain;

use App\HttpException;

/**
 * Aturan perlindungan pengelolaan akun pengguna.
 *
 * Dipanggil di dalam transaksi (setelah penguncian baris FOR UPDATE) agar
 * seluruh invarians tetap terjaga meski ada permintaan bersamaan.
 */
final class UserPolicy
{
    public const ROLE_SUPER_ADMIN = 'Super Admin';

    public const ROLE_ADMIN = 'Admin';

    /** Hanya Super Admin yang boleh mengelola akun; Admin tidak boleh menyentuh Super Admin. */
    public static function assertCanManage(array $actor, array $target): void
    {
        $actorRole = (string) ($actor['role'] ?? '');
        if ($actorRole !== self::ROLE_SUPER_ADMIN) {
            if (($target['role'] ?? '') === self::ROLE_SUPER_ADMIN) {
                throw new HttpException(403, 'Admin tidak dapat mengelola akun Super Admin.');
            }
            throw new HttpException(403, 'Anda tidak memiliki akses.');
        }
    }

    /**
     * Validasi aturan saat mengubah data akun (termasuk role dan status aktif).
     *
     * @param  int  $otherActiveSuperAdminCount  jumlah Super Admin aktif lain (di luar $target)
     */
    public static function assertCanUpdate(
        array $actor,
        array $target,
        string $newRole,
        bool $newIsActive,
        int $otherActiveSuperAdminCount,
    ): void {
        self::assertCanManage($actor, $target);

        $isSelf = (int) $target['id'] === (int) ($actor['id'] ?? 0);
        if ($isSelf && ! $newIsActive) {
            throw new HttpException(409, 'Anda tidak dapat menonaktifkan akun sendiri.');
        }

        $targetIsActiveSuperAdmin = ($target['role'] ?? '') === self::ROLE_SUPER_ADMIN && (bool) ($target['is_active'] ?? false);
        if ($targetIsActiveSuperAdmin && $otherActiveSuperAdminCount === 0) {
            if ($newRole !== self::ROLE_SUPER_ADMIN) {
                throw new HttpException(409, 'Super Admin aktif terakhir tidak dapat diturunkan perannya.');
            }
            if (! $newIsActive) {
                throw new HttpException(409, 'Super Admin aktif terakhir tidak dapat dinonaktifkan.');
            }
        }
    }

    /** Validasi aturan saat mengubah status aktif/nonaktif akun. */
    public static function assertCanChangeStatus(
        array $actor,
        array $target,
        bool $newIsActive,
        int $otherActiveSuperAdminCount,
    ): void {
        self::assertCanManage($actor, $target);

        $isSelf = (int) $target['id'] === (int) ($actor['id'] ?? 0);
        if ($isSelf && ! $newIsActive) {
            throw new HttpException(409, 'Anda tidak dapat menonaktifkan akun sendiri.');
        }

        $targetIsActiveSuperAdmin = ($target['role'] ?? '') === self::ROLE_SUPER_ADMIN && (bool) ($target['is_active'] ?? false);
        if ($targetIsActiveSuperAdmin && ! $newIsActive && $otherActiveSuperAdminCount === 0) {
            throw new HttpException(409, 'Super Admin aktif terakhir tidak dapat dinonaktifkan.');
        }
    }

    /** Validasi aturan saat menghapus akun. */
    public static function assertCanDelete(
        array $actor,
        array $target,
        int $otherActiveSuperAdminCount,
    ): void {
        self::assertCanManage($actor, $target);

        if ((int) $target['id'] === (int) ($actor['id'] ?? 0)) {
            throw new HttpException(409, 'Anda tidak dapat menghapus akun sendiri.');
        }

        $targetIsActiveSuperAdmin = ($target['role'] ?? '') === self::ROLE_SUPER_ADMIN && (bool) ($target['is_active'] ?? false);
        if ($targetIsActiveSuperAdmin && $otherActiveSuperAdminCount === 0) {
            throw new HttpException(409, 'Super Admin aktif terakhir tidak dapat dihapus.');
        }
    }

    /** Validasi aturan saat mereset kata sandi akun. */
    public static function assertCanResetPassword(array $actor, array $target): void
    {
        self::assertCanManage($actor, $target);
    }
}
