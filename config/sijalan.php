<?php

declare(strict_types=1);

$trustedProxies = trim((string) env('TRUSTED_PROXIES', ''));
if ($trustedProxies === '' && filter_var(env('TRUST_PROXY', false), FILTER_VALIDATE_BOOL)) {
    // Kompatibilitas pengaturan lama TRUST_PROXY=1: percayai proxy yang langsung terhubung.
    $trustedProxies = 'REMOTE_ADDR';
}

return [
    'import_max_rows' => max(1, min(100000, (int) env('IMPORT_MAX_ROWS', 2000))),
    'upload_dir' => storage_path('app/uploads'),

    /*
     * Daftar IP/CIDR reverse proxy tepercaya, dipisah koma (mis. "10.0.0.5,192.168.1.0/24").
     * Kosongkan bila aplikasi diakses langsung tanpa reverse proxy.
     */
    'trusted_proxies' => $trustedProxies === ''
        ? []
        : array_values(array_filter(array_map('trim', explode(',', $trustedProxies)))),

    'rate_limit' => [
        'publik_per_menit' => max(1, (int) env('RATE_LIMIT_PUBLIK_PER_MENIT', 60)),
        'login_per_menit' => max(1, (int) env('RATE_LIMIT_LOGIN_PER_MENIT', 30)),
    ],

    /*
     * Batas login gagal dalam 15 menit (LoginAttemptRepository).
     * per_username: dari satu IP untuk satu akun. per_akun: dari semua IP untuk satu akun.
     * Batas per IP dibuat lebih longgar dari batas per username karena satu kantor
     * biasanya keluar ke internet melalui satu IP (NAT) yang sama.
     */
    'login_lock' => [
        'per_username' => max(1, (int) env('LOGIN_MAX_GAGAL_PER_USERNAME', 5)),
        'per_akun' => max(1, (int) env('LOGIN_MAX_GAGAL_PER_AKUN', 50)),
        'per_ip' => max(1, (int) env('LOGIN_MAX_GAGAL_PER_IP', 20)),
    ],
];
