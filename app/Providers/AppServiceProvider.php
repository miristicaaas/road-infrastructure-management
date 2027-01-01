<?php

declare(strict_types=1);

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        $this->configureTrustedProxies();
        $this->configureRateLimiters();
    }

    /**
     * Header X-Forwarded-* hanya dipercaya dari proxy yang terdaftar di TRUSTED_PROXIES.
     * Tanpa ini, di belakang reverse proxy seluruh pengguna terlihat ber-IP sama,
     * sehingga batas percobaan login per IP dapat mengunci semua pegawai sekaligus.
     */
    private function configureTrustedProxies(): void
    {
        $proxies = config('sijalan.trusted_proxies');
        if (is_array($proxies) && $proxies !== []) {
            TrustProxies::at($proxies);
        }
    }

    private function configureRateLimiters(): void
    {
        // Identitas & logo instansi: dibuka sebelum login (halaman login), dibatasi per IP.
        RateLimiter::for('publik', static fn (Request $request): Limit => Limit::perMinute(
            (int) config('sijalan.rate_limit.publik_per_menit', 60),
        )->by($request->ip()));

        // Lapisan pertama sebelum pembatasan login berbasis database (LoginAttemptRepository).
        RateLimiter::for('login', static fn (Request $request): Limit => Limit::perMinute(
            (int) config('sijalan.rate_limit.login_per_menit', 30),
        )->by($request->ip()));
    }
}
