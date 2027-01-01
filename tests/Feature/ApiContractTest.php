<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use Tests\TestCase;

final class ApiContractTest extends TestCase
{
    protected function tearDown(): void
    {
        Auth::setUserLoader(null);
        parent::tearDown();
    }

    public function test_spa_root_renders_with_security_headers(): void
    {
        $res = $this->get('/');

        $res->assertOk();
        $res->assertSee('<div id="app"></div>', false);
        $res->assertSee('js/main.js', false);
        $res->assertHeader('X-Content-Type-Options', 'nosniff');
        $res->assertHeader('X-Frame-Options', 'DENY');
        $res->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        $csp = (string) $res->headers->get('Content-Security-Policy');
        $this->assertStringContainsString("script-src 'self'", $csp);
        $this->assertStringContainsString('https://tile.openstreetmap.org', $csp);
        $this->assertStringContainsString('https://*.basemaps.cartocdn.com', $csp);
        $this->assertStringContainsString('https://server.arcgisonline.com', $csp);
    }

    public function test_csrf_endpoint_and_middleware_enforcement(): void
    {
        $csrfRes = $this->getJson('/api/auth/csrf');
        $csrfRes->assertOk();
        $token = (string) $csrfRes->json('token');
        $this->assertNotEmpty($token);

        // Permintaan mutasi tanpa header X-CSRF-TOKEN wajib ditolak 419
        $noCsrf = $this->postJson('/api/auth/logout');
        $noCsrf->assertStatus(419);
        $noCsrf->assertJsonPath('error', 'Token CSRF tidak valid.');

        // Permintaan mutasi dengan token CSRF valid diteruskan ke controller
        $withCsrf = $this->withHeader('X-CSRF-TOKEN', $token)->postJson('/api/auth/logout');
        $withCsrf->assertOk();
        $withCsrf->assertJsonPath('ok', true);
    }

    public function test_protected_endpoints_require_authentication(): void
    {
        foreach (['/api/auth/me', '/api/tahun', '/api/dashboard', '/api/ruas', '/api/jembatan', '/api/trotoar', '/api/riwayat', '/api/dokumen', '/api/cari'] as $endpoint) {
            $res = $this->getJson($endpoint);
            $res->assertStatus(401);
        }

        $notFound = $this->getJson('/api/endpoint-tidak-dikenal');
        $notFound->assertStatus(404);
        $notFound->assertJsonPath('error', 'Endpoint tidak ditemukan.');
    }

    public function test_super_admin_only_endpoints_reject_regular_admin(): void
    {
        Auth::setUserLoader(static fn (int $id): ?array => $id === 20
            ? [
                'id' => 20,
                'username' => 'admin_uji',
                'full_name' => 'Admin Uji',
                'role' => 'Admin',
                'is_active' => 1,
                'password_version' => 1,
                'must_change_password' => 0,
            ]
            : null);

        $session = [
            'user' => ['id' => 20, 'username' => 'admin_uji', 'full_name' => 'Admin Uji', 'role' => 'Admin', 'must_change_password' => false],
            'password_version' => 1,
            'last_activity' => time(),
        ];

        $this->withSession($session)->getJson('/api/pengguna')->assertStatus(403);
        $this->withSession($session)->getJson('/api/audit/login-gagal')->assertStatus(403);

        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/tahun/2025/kunci', ['terkunci' => true])
            ->assertStatus(403);

        $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/tahun/kunci-lewat')
            ->assertStatus(403);
    }

    public function test_must_change_password_blocks_regular_endpoints_but_allows_me(): void
    {
        Auth::setUserLoader(static fn (int $id): ?array => $id === 21
            ? [
                'id' => 21,
                'username' => 'admin_reset',
                'full_name' => 'Admin Reset',
                'role' => 'Admin',
                'is_active' => 1,
                'password_version' => 2,
                'must_change_password' => 1,
            ]
            : null);

        $session = [
            'user' => ['id' => 21, 'username' => 'admin_reset', 'full_name' => 'Admin Reset', 'role' => 'Admin', 'must_change_password' => true],
            'password_version' => 2,
            'last_activity' => time(),
        ];

        $this->withSession($session)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.must_change_password', true);

        $this->withSession($session)
            ->getJson('/api/ruas')
            ->assertStatus(403)
            ->assertJsonPath('details.must_change_password', true);
    }
}
