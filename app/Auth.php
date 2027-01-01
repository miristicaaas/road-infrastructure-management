<?php

declare(strict_types=1);

namespace App;

use App\Repository\AuthRepository;
use App\Repository\DuaLangkahRepository;
use App\Repository\LoginAttemptRepository;
use Illuminate\Support\Facades\Session;

/**
 * Autentikasi sesi berbasis Laravel Session dengan perlindungan penuh:
 * batas idle 30 menit, validasi password_version/is_active tiap permintaan,
 * rate-limit login gagal, regenerasi ID sesi, dan pencatatan AuditLog.
 */
final class Auth
{
    private const IDLE_TIMEOUT = 1800; // 30 menit

    /** Hash dummy agar waktu verifikasi tetap seragam saat username tidak ditemukan. */
    private const DUMMY_PASSWORD_HASH = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';

    /** @var ?callable(int): ?array */
    private static $userLoader = null;

    /** @param ?callable(int): ?array $loader Pengganti pembaca pengguna (khusus pengujian unit). */
    public static function setUserLoader(?callable $loader): void
    {
        self::$userLoader = $loader;
    }

    public static function start(): void
    {
        // Dikelola otomatis oleh middleware StartSession Laravel.
    }

    public static function user(): ?array
    {
        $user = Session::get('user');
        if (! is_array($user) || ! isset($user['id'])) {
            return null;
        }

        $now = time();
        $lastActivity = (int) Session::get('last_activity', 0);
        if ($lastActivity > 0 && ($now - $lastActivity) > self::IDLE_TIMEOUT) {
            self::destroySession();

            return null;
        }
        Session::put('last_activity', $now);

        $freshUser = self::$userLoader !== null
            ? (self::$userLoader)((int) $user['id'])
            : (new AuthRepository)->findById((int) $user['id']);
        $rawVersion = Session::get('password_version');
        $sessionVersion = $rawVersion !== null ? (int) $rawVersion : null;
        try {
            $validated = self::validateFreshUser($freshUser, $sessionVersion);
            Session::put('user', $validated);
        } catch (HttpException $e) {
            self::destroySession();
            throw $e;
        }
        Session::put('user_checked_at', $now);

        return $validated;
    }

    /**
     * Memeriksa kecocokan sesi terhadap data terbaru di database.
     * Sesi langsung batal bila akun dihapus, dinonaktifkan, atau versi kata sandi berubah.
     */
    public static function validateFreshUser(?array $freshUser, ?int $sessionPasswordVersion): array
    {
        if (! $freshUser || ! (bool) $freshUser['is_active']) {
            throw new HttpException(401, 'Silakan login terlebih dahulu.');
        }
        $dbVersion = (int) ($freshUser['password_version'] ?? 0);
        if ($sessionPasswordVersion === null || $dbVersion !== $sessionPasswordVersion) {
            throw new HttpException(401, 'Sesi berakhir karena kata sandi diubah. Silakan login kembali.');
        }

        return [
            'id' => (int) $freshUser['id'],
            'username' => $freshUser['username'],
            'full_name' => $freshUser['full_name'],
            'role' => $freshUser['role'],
            'must_change_password' => (bool) ($freshUser['must_change_password'] ?? false),
        ];
    }

    public static function attempt(string $username, string $password, string $kode = ''): ?array
    {
        $attempts = new LoginAttemptRepository;
        $attempts->deleteOlderThan24Hours();

        $ip = Http::clientIp();
        if ($attempts->isRateLimited($username, $ip)) {
            AuditLog::recordWithoutSession(
                $username,
                null,
                'login',
                'auth',
                $username,
                'ditolak',
                null,
                ['alasan' => 'batas_percobaan'],
            );
            throw new HttpException(429, 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.');
        }

        $repo = new AuthRepository;
        $row = $repo->findByUsernameForLogin($username);
        $passwordMatches = password_verify($password, $row ? $row['password_hash'] : self::DUMMY_PASSWORD_HASH);
        if (! $row || ! (bool) $row['is_active'] || ! $passwordMatches) {
            $attempts->recordFailure($username, $ip);
            $reason = ! $row
                ? 'akun_tidak_ditemukan'
                : (! (bool) $row['is_active'] ? 'akun_nonaktif' : 'kata_sandi_salah');
            AuditLog::recordWithoutSession(
                $username,
                $row ? (string) $row['role'] : null,
                'login',
                'auth',
                $username,
                'gagal',
                null,
                ['alasan' => $reason],
                $row ? (int) $row['id'] : null,
            );

            return null;
        }

        $duaLangkah = new DuaLangkahRepository;
        if ($duaLangkah->aktif((int) $row['id'])) {
            self::verifikasiDuaLangkah($duaLangkah, $attempts, $row, $username, $ip, $kode);
        }

        $attempts->clearAfterSuccess($username, $ip);
        $repo->touchLastLogin((int) $row['id']);

        Session::migrate(true);
        $now = time();
        $sessionUser = [
            'id' => (int) $row['id'],
            'username' => $row['username'],
            'full_name' => $row['full_name'],
            'role' => $row['role'],
            'must_change_password' => (bool) $row['must_change_password'],
        ];
        Session::put('user', $sessionUser);
        Session::put('password_version', (int) $row['password_version']);
        Session::put('last_activity', $now);
        Session::put('user_checked_at', $now);

        AuditLog::record(
            'login',
            'auth',
            (string) $row['id'],
            null,
            ['username' => $row['username']],
            'berhasil',
            $sessionUser,
        );

        return $sessionUser;
    }

    private static function verifikasiDuaLangkah(
        DuaLangkahRepository $repo,
        LoginAttemptRepository $attempts,
        array $row,
        string $username,
        string $ip,
        string $kode,
    ): void {
        if (trim($kode) === '') {
            throw new HttpException(401, 'Masukkan kode dari aplikasi autentikator.', ['perlu_kode' => true]);
        }
        $dibatasi = $attempts->isCodeRateLimited($username);
        if (! $dibatasi && $repo->verifikasi((int) $row['id'], $kode)) {
            return;
        }
        if (! $dibatasi) {
            $attempts->recordFailure($username, $ip, '2fa');
        }
        AuditLog::recordWithoutSession(
            $username,
            (string) $row['role'],
            'login',
            'auth',
            $username,
            $dibatasi ? 'ditolak' : 'gagal',
            null,
            ['alasan' => $dibatasi ? 'batas_percobaan_2fa' : 'kode_2fa_salah'],
            (int) $row['id'],
        );
        if ($dibatasi) {
            throw new HttpException(429, 'Terlalu banyak kode salah. Coba lagi beberapa menit lagi.');
        }
        throw new HttpException(401, 'Kode verifikasi salah atau sudah dipakai.', ['perlu_kode' => true]);
    }

    /** Memperbarui penanda sesi milik pengguna sendiri tepat setelah ganti kata sandi. */
    public static function refreshAfterPasswordChange(int $newPasswordVersion): void
    {
        Session::migrate(true);
        Session::put('password_version', $newPasswordVersion);
        $user = Session::get('user');
        if (is_array($user)) {
            $user['must_change_password'] = false;
            Session::put('user', $user);
        }
        Session::put('user_checked_at', time());
    }

    public static function logout(): void
    {
        $user = Session::get('user');
        self::destroySession();
        if (is_array($user) && isset($user['id'])) {
            AuditLog::record(
                'logout',
                'auth',
                (string) $user['id'],
                null,
                null,
                'berhasil',
                $user,
            );
        }
    }

    /**
     * Pastikan pengguna sudah login dan memenuhi level role minimum.
     *
     * Hierarki: Super Admin >= Admin.
     */
    public static function require(?string $role = null, bool $allowPasswordChangeRequired = false): array
    {
        $user = self::user();
        if (! $user) {
            throw new HttpException(401, 'Silakan login terlebih dahulu.');
        }
        if ($role !== null && ! self::hasRole($user['role'], $role)) {
            throw new HttpException(403, 'Anda tidak memiliki akses.');
        }
        if (! $allowPasswordChangeRequired && ! empty($user['must_change_password'])) {
            throw new HttpException(
                403,
                'Anda wajib mengganti kata sandi terlebih dahulu.',
                ['must_change_password' => true],
            );
        }

        return $user;
    }

    public static function hasRole(string $userRole, string $required): bool
    {
        if ($userRole === 'Super Admin') {
            return true;
        }

        return $userRole === $required;
    }

    public static function csrfToken(): string
    {
        $token = Session::token();
        if (! is_string($token) || $token === '') {
            Session::regenerateToken();
            $token = (string) Session::token();
        }

        return $token;
    }

    public static function assertCsrf(): void
    {
        $header = (string) request()->header('X-CSRF-TOKEN', '');
        if (! hash_equals(self::csrfToken(), $header)) {
            throw new HttpException(419, 'Token CSRF tidak valid.');
        }
    }

    private static function destroySession(): void
    {
        Session::invalidate();
        Session::regenerateToken();
    }
}
