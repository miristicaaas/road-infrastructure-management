<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Config;
use App\Http;
use App\HttpException;
use App\Repository\UserRepository;
use App\Validation\UserValidator;

final class AuthController extends Controller
{
    public function __construct(private UserRepository $users = new UserRepository) {}

    public function csrf(): array
    {
        return ['token' => Auth::csrfToken()];
    }

    public function login(): array
    {
        $in = Http::body();
        $user = Auth::attempt(
            trim((string) ($in['username'] ?? '')),
            (string) ($in['password'] ?? ''),
            (string) ($in['kode'] ?? ''),
        );
        if (! $user) {
            throw new HttpException(401, 'Username atau kata sandi salah.');
        }

        return ['user' => $user, 'config' => self::clientConfig()];
    }

    public function logout(): array
    {
        Auth::logout();

        return ['ok' => true];
    }

    public function me(): array
    {
        return ['user' => Auth::require(null, true), 'config' => self::clientConfig()];
    }

    private static function clientConfig(): array
    {
        return [
            'import_max_rows' => Config::importMaxRows(),
        ];
    }

    public function changePassword(): array
    {
        $user = Auth::require(null, true);
        try {
            $in = UserValidator::validateChangePassword(Http::body());
            $newHash = password_hash($in['new_password'], PASSWORD_DEFAULT);
            $newVersion = $this->users->changeOwnPassword((int) $user['id'], $in['current_password'], $newHash);
        } catch (HttpException $e) {
            AuditLog::record(
                'ganti_password',
                'akun',
                (string) $user['id'],
                null,
                ['alasan' => $e->getMessage()],
                'gagal',
                $user,
            );
            throw $e;
        }

        Auth::refreshAfterPasswordChange($newVersion);
        AuditLog::record('ganti_password', 'akun', (string) $user['id'], null, null, 'berhasil', $user);

        return ['ok' => true, 'user' => Auth::user()];
    }
}
