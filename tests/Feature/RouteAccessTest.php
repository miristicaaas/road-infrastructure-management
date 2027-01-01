<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as RouteFacade;
use Tests\TestCase;

/**
 * Menjamin setiap endpoint API dilindungi middleware akses di tingkat route,
 * sehingga endpoint baru yang lupa diberi pembatasan langsung gagal diuji.
 */
final class RouteAccessTest extends TestCase
{
    /** Endpoint yang memang terbuka tanpa login (method + URI). */
    private const PUBLIC_ENDPOINTS = [
        'GET api/auth/csrf',
        'POST api/auth/login',
        'POST api/auth/logout',
        'GET api/pengaturan',
        'GET api/pengaturan/logo',
    ];

    private const SUPER_ADMIN_ONLY = [
        'POST api/tahun/kunci-lewat',
        'POST api/tahun/{year}/kunci',
        'POST api/tahun/{year}/hapus-data',
        'GET api/pengguna',
        'POST api/pengguna',
        'DELETE api/pengguna/{id}',
        'GET api/audit/login-gagal',
        'PUT api/pengaturan',
        'POST api/pengaturan/logo',
    ];

    protected function tearDown(): void
    {
        Auth::setUserLoader(null);
        parent::tearDown();
    }

    /** @return array<string, list<string>> */
    private function apiRoutes(): array
    {
        $out = [];
        /** @var Route $route */
        foreach (RouteFacade::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/')) {
                continue;
            }
            foreach ($route->methods() as $method) {
                if ($method === 'HEAD') {
                    continue;
                }
                $out["{$method} {$route->uri()}"] = $route->gatherMiddleware();
            }
        }

        return $out;
    }

    public function test_every_private_api_route_has_access_middleware(): void
    {
        $routes = $this->apiRoutes();
        $this->assertNotEmpty($routes);

        foreach ($routes as $key => $middleware) {
            $hasAccess = (bool) array_filter($middleware, static fn ($m): bool => is_string($m) && ($m === 'akses' || str_starts_with($m, 'akses:')));
            if (in_array($key, self::PUBLIC_ENDPOINTS, true)) {
                $this->assertFalse($hasAccess, "{$key} seharusnya publik.");

                continue;
            }
            $this->assertTrue($hasAccess, "{$key} belum diberi middleware 'akses'.");
        }
    }

    public function test_public_endpoints_are_rate_limited(): void
    {
        $routes = $this->apiRoutes();
        foreach (self::PUBLIC_ENDPOINTS as $key) {
            if (in_array($key, ['GET api/auth/csrf', 'POST api/auth/logout'], true)) {
                continue;
            }
            $this->assertArrayHasKey($key, $routes);
            $throttled = (bool) array_filter($routes[$key], static fn ($m): bool => is_string($m) && str_starts_with($m, 'throttle:'));
            $this->assertTrue($throttled, "{$key} belum dibatasi throttle.");
        }
    }

    public function test_sensitive_routes_require_super_admin(): void
    {
        $routes = $this->apiRoutes();
        foreach (self::SUPER_ADMIN_ONLY as $key) {
            $this->assertArrayHasKey($key, $routes);
            $this->assertContains('akses:superadmin', $routes[$key], "{$key} harus khusus Super Admin.");
        }
    }

    public function test_admin_cannot_purge_year_data(): void
    {
        Auth::setUserLoader(static fn (int $id): ?array => $id === 2
            ? ['id' => 2, 'username' => 'admin', 'full_name' => 'Admin', 'role' => 'Admin', 'is_active' => 1, 'password_version' => 1, 'must_change_password' => 0]
            : null);
        $session = [
            'user' => ['id' => 2, 'username' => 'admin', 'full_name' => 'Admin', 'role' => 'Admin', 'must_change_password' => false],
            'password_version' => 1,
            'last_activity' => time(),
        ];
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/tahun/2026/hapus-data', ['confirm_tahun' => 2026])
            ->assertStatus(403)
            ->assertJsonPath('error', 'Anda tidak memiliki akses.');
    }

    public function test_public_portal_is_removed(): void
    {
        foreach (['tahun', 'ruas', 'ruas/11', 'jembatan', 'jembatan/99.99.011.001'] as $path) {
            $this->getJson("/api/publik/{$path}")->assertStatus(404);
        }
    }

    public function test_guest_is_rejected_before_reaching_controller(): void
    {
        foreach (['riwayat', 'dokumen', 'trotoar', 'ruas', 'jembatan', 'dashboard', 'audit'] as $path) {
            $this->getJson("/api/{$path}")->assertStatus(401);
        }
    }

    public function test_rate_limit_returns_json_429(): void
    {
        config(['sijalan.rate_limit.login_per_menit' => 2]);
        $csrf = (string) $this->getJson('/api/auth/csrf')->json('token');

        $last = null;
        for ($i = 0; $i < 3; $i++) {
            $last = $this->withHeader('X-CSRF-TOKEN', $csrf)
                ->postJson('/api/auth/login', ['username' => '', 'password' => '']);
            if ($last->status() === 429) {
                break;
            }
        }

        $this->assertNotNull($last);
        $last->assertStatus(429);
        $last->assertJsonPath('error', 'Terlalu banyak permintaan. Coba lagi beberapa saat lagi.');
        $this->assertTrue($last->headers->has('Retry-After'));
    }
}
