<?php

declare(strict_types=1);

namespace App\Validation;

use App\Domain\UserPolicy;
use App\HttpException;

final class UserValidator
{
    public const ROLES = [UserPolicy::ROLE_SUPER_ADMIN, UserPolicy::ROLE_ADMIN];

    public const MIN_PASSWORD_LENGTH = 12;

    public const MAX_PASSWORD_LENGTH = 128;

    private const USERNAME_PATTERN = '/^[A-Za-z0-9._-]{3,50}$/';

    /** @return array{username: string, full_name: string, role: string, password: string, is_active: bool, must_change_password: bool} */
    public static function validateCreate(array $in): array
    {
        $err = [];

        $username = trim((string) ($in['username'] ?? ''));
        if ($username === '') {
            $err['username'] = 'Username wajib diisi.';
        } elseif (! preg_match(self::USERNAME_PATTERN, $username)) {
            $err['username'] = 'Username harus 3 sampai 50 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).';
        }

        $fullName = Rules::maxLength(trim((string) ($in['full_name'] ?? '')), 100, 'full_name', $err);
        if ($fullName === '') {
            $err['full_name'] = 'Nama lengkap wajib diisi.';
        }

        $role = (string) ($in['role'] ?? UserPolicy::ROLE_ADMIN);
        if (! in_array($role, self::ROLES, true)) {
            $err['role'] = 'Role harus Super Admin atau Admin.';
        }

        $password = (string) ($in['password'] ?? '');
        $passwordErr = self::validatePassword($password);
        if ($passwordErr !== null) {
            $err['password'] = $passwordErr;
        }

        $isActive = true;
        if (array_key_exists('is_active', $in)) {
            $parsed = self::parseBool($in['is_active']);
            if ($parsed === null) {
                $err['is_active'] = 'Status aktif tidak valid.';
            } else {
                $isActive = $parsed;
            }
        }

        $mustChange = false;
        if (array_key_exists('must_change_password', $in)) {
            $parsed = self::parseBool($in['must_change_password']);
            if ($parsed === null) {
                $err['must_change_password'] = 'Nilai wajib ganti kata sandi tidak valid.';
            } else {
                $mustChange = $parsed;
            }
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'username' => $username,
            'full_name' => $fullName,
            'role' => $role,
            'password' => $password,
            'is_active' => $isActive,
            'must_change_password' => $mustChange,
        ];
    }

    /** @return array{username: string, full_name: string, role: string, is_active: bool} */
    public static function validateUpdate(array $in): array
    {
        $err = [];

        $username = trim((string) ($in['username'] ?? ''));
        if ($username === '') {
            $err['username'] = 'Username wajib diisi.';
        } elseif (! preg_match(self::USERNAME_PATTERN, $username)) {
            $err['username'] = 'Username harus 3 sampai 50 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).';
        }

        $fullName = Rules::maxLength(trim((string) ($in['full_name'] ?? '')), 100, 'full_name', $err);
        if ($fullName === '') {
            $err['full_name'] = 'Nama lengkap wajib diisi.';
        }

        $role = (string) ($in['role'] ?? '');
        if (! in_array($role, self::ROLES, true)) {
            $err['role'] = 'Role harus Super Admin atau Admin.';
        }

        $isActive = self::parseBool($in['is_active'] ?? null);
        if ($isActive === null) {
            $err['is_active'] = 'Status aktif harus bernilai benar atau salah.';
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'username' => $username,
            'full_name' => $fullName,
            'role' => $role,
            'is_active' => $isActive,
        ];
    }

    public static function validateStatus(array $in): bool
    {
        if (! array_key_exists('is_active', $in)) {
            throw new HttpException(422, 'Data tidak valid.', ['is_active' => 'Status aktif wajib diisi.']);
        }
        $isActive = self::parseBool($in['is_active']);
        if ($isActive === null) {
            throw new HttpException(422, 'Data tidak valid.', ['is_active' => 'Status aktif harus bernilai benar atau salah.']);
        }

        return $isActive;
    }

    /** @return array{current_password: string, new_password: string} */
    public static function validateChangePassword(array $in): array
    {
        $err = [];

        $current = (string) ($in['current_password'] ?? '');
        if ($current === '') {
            $err['current_password'] = 'Kata sandi saat ini wajib diisi.';
        }

        $new = (string) ($in['new_password'] ?? '');
        $newErr = self::validatePassword($new);
        if ($newErr !== null) {
            $err['new_password'] = $newErr;
        } elseif ($current !== '' && hash_equals($current, $new)) {
            $err['new_password'] = 'Kata sandi baru harus berbeda dari kata sandi saat ini.';
        }

        if (array_key_exists('confirm_password', $in)) {
            $confirm = (string) $in['confirm_password'];
            if (! hash_equals($new, $confirm)) {
                $err['confirm_password'] = 'Konfirmasi kata sandi tidak cocok.';
            }
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'current_password' => $current,
            'new_password' => $new,
        ];
    }

    public static function validatePassword(string $password): ?string
    {
        if ($password === '') {
            return 'Kata sandi wajib diisi.';
        }
        $length = mb_strlen($password, 'UTF-8');
        if ($length < self::MIN_PASSWORD_LENGTH) {
            return 'Kata sandi minimal '.self::MIN_PASSWORD_LENGTH.' karakter.';
        }
        if ($length > self::MAX_PASSWORD_LENGTH) {
            return 'Kata sandi maksimal '.self::MAX_PASSWORD_LENGTH.' karakter.';
        }

        return null;
    }

    /**
     * Menghasilkan kata sandi sementara acak yang aman secara kriptografis.
     * Menghindari karakter yang mudah tertukar (0/O, 1/l/I).
     */
    public static function generateTemporaryPassword(int $length = 14): string
    {
        $length = max($length, self::MIN_PASSWORD_LENGTH);
        $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        $lower = 'abcdefghijkmnopqrstuvwxyz';
        $digits = '23456789';
        $symbols = '!@#$%&*?-';
        $all = $upper.$lower.$digits.$symbols;

        $chars = [
            $upper[random_int(0, strlen($upper) - 1)],
            $lower[random_int(0, strlen($lower) - 1)],
            $digits[random_int(0, strlen($digits) - 1)],
            $symbols[random_int(0, strlen($symbols) - 1)],
        ];

        $allMax = strlen($all) - 1;
        while (count($chars) < $length) {
            $chars[] = $all[random_int(0, $allMax)];
        }

        // Acak urutan dengan Fisher-Yates menggunakan random_int.
        for ($i = count($chars) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]];
        }

        return implode('', $chars);
    }

    public static function parseBool(mixed $value): ?bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if ($value === 1 || $value === '1' || $value === 'true') {
            return true;
        }
        if ($value === 0 || $value === '0' || $value === 'false') {
            return false;
        }

        return null;
    }
}
