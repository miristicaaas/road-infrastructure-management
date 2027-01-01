<?php

declare(strict_types=1);

use App\Http\Middleware\ApiCsrfMiddleware;
use App\Http\Middleware\RequireAccess;
use App\Http\Middleware\SecurityHeadersMiddleware;
use App\HttpException;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeadersMiddleware::class);

        $middleware->alias([
            RequireAccess::ALIAS => RequireAccess::class,
        ]);

        $middleware->group('api', [
            EncryptCookies::class,
            AddQueuedCookiesToResponse::class,
            StartSession::class,
            ApiCsrfMiddleware::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontReport([HttpException::class]);

        $exceptions->render(function (HttpException $e, Request $request) {
            return response()->json([
                'error' => $e->getMessage(),
                'details' => $e->details,
            ], $e->status);
        });

        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json([
                    'error' => 'Endpoint tidak ditemukan.',
                    'details' => [],
                ], 404);
            }

            return null;
        });

        $exceptions->render(function (MethodNotAllowedHttpException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json([
                    'error' => 'Metode tidak diizinkan.',
                    'details' => [],
                ], 405);
            }

            return null;
        });

        $exceptions->render(function (HttpExceptionInterface $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }
            $status = $e->getStatusCode();
            $message = match ($status) {
                429 => 'Terlalu banyak permintaan. Coba lagi beberapa saat lagi.',
                503 => 'Aplikasi sedang dalam pemeliharaan. Coba lagi nanti.',
                default => $status >= 500 ? 'Terjadi kesalahan pada server.' : 'Permintaan tidak dapat diproses.',
            };

            return response()->json([
                'error' => $message,
                'details' => [],
            ], $status, $e->getHeaders());
        });

        $exceptions->render(function (Throwable $e, Request $request) {
            if ($request->is('api/*')) {
                // 42S02/42S22: tabel atau kolom belum ada, artinya kode sudah baru tetapi migrasi belum dijalankan.
                if ($e instanceof PDOException && in_array($e->getCode(), ['42S02', '42S22'], true)) {
                    return response()->json([
                        'error' => 'Struktur database belum diperbarui. Jalankan migrasi database sesuai docs/MIGRASI.md bagian 2.',
                    ], 500);
                }

                return response()->json([
                    'error' => config('app.debug') ? $e->getMessage() : 'Terjadi kesalahan pada server.',
                ], 500);
            }

            return null;
        });
    })->create();
