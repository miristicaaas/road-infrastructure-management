<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Auth;
use App\Domain\UserPolicy;
use Closure;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Gerbang akses di tingkat route (alias: `akses`).
 *
 * Contoh pemakaian di routes/api.php:
 *   ->middleware('akses')                          wajib login
 *   ->middleware('akses:admin')                    Admin atau Super Admin
 *   ->middleware('akses:superadmin')               khusus Super Admin
 *   ->middleware('akses:login,ganti-password')     wajib login, tetap boleh walau wajib ganti kata sandi
 *
 * Pemeriksaan Auth::require() di dalam controller tetap dipertahankan sebagai
 * lapisan kedua, tetapi route baru tanpa middleware ini akan ditolak oleh
 * pengujian RouteAccessTest.
 */
final class RequireAccess
{
    public const ALIAS = 'akses';

    public function handle(Request $request, Closure $next, string $level = 'login', string ...$flags): Response
    {
        $role = match ($level) {
            'login' => null,
            'admin' => UserPolicy::ROLE_ADMIN,
            'superadmin' => UserPolicy::ROLE_SUPER_ADMIN,
            default => throw new InvalidArgumentException("Level akses tidak dikenal: {$level}"),
        };

        Auth::require($role, in_array('ganti-password', $flags, true));

        return $next($request);
    }
}
