<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Http;
use App\HttpException;
use App\Repository\DuaLangkahRepository;
use App\Support\Totp;

/** Verifikasi dua langkah milik pengguna yang sedang login. */
final class DuaLangkahController extends Controller
{
    public function __construct(private DuaLangkahRepository $repo = new DuaLangkahRepository) {}

    /** GET /api/auth/2fa */
    public function show(): array
    {
        return ['data' => $this->repo->status((int) Auth::require()['id'])];
    }

    /** POST /api/auth/2fa/siapkan — membuat kunci yang belum aktif. */
    public function siapkan(): array
    {
        $user = $this->denganKataSandi();
        $rahasia = $this->repo->siapkan((int) $user['id']);

        return ['data' => [
            'kunci' => $rahasia,
            'uri' => Totp::uri($rahasia, (string) $user['username'], (string) config('app.name')),
        ]];
    }

    /** POST /api/auth/2fa/aktifkan — konfirmasi dengan kode pertama. */
    public function aktifkan(): array
    {
        $user = Auth::require();
        $pemulihan = $this->repo->aktifkan((int) $user['id'], trim((string) (Http::body()['kode'] ?? '')));
        AuditLog::record('aktifkan_2fa', 'akun', (string) $user['id'], null, null, 'berhasil', $user);

        return ['data' => ['kode_pemulihan' => $pemulihan]];
    }

    /** POST /api/auth/2fa/matikan — wajib kata sandi dan kode yang masih berlaku. */
    public function matikan(): array
    {
        $user = $this->denganKataSandi();
        if (! $this->repo->verifikasi((int) $user['id'], (string) (Http::body()['kode'] ?? ''))) {
            AuditLog::record('matikan_2fa', 'akun', (string) $user['id'], null, ['alasan' => 'kode_salah'], 'gagal', $user);
            throw new HttpException(422, 'Kode verifikasi salah.', ['kode' => 'Kode verifikasi salah atau sudah dipakai.']);
        }
        $this->repo->matikan((int) $user['id']);
        AuditLog::record('matikan_2fa', 'akun', (string) $user['id'], null, null, 'berhasil', $user);

        return ['ok' => true];
    }

    private function denganKataSandi(): array
    {
        $user = Auth::require();
        if (! $this->repo->kataSandiCocok((int) $user['id'], (string) (Http::body()['password'] ?? ''))) {
            AuditLog::record('konfirmasi_kata_sandi', 'akun', (string) $user['id'], null, ['alasan' => 'kata_sandi_salah'], 'gagal', $user);
            throw new HttpException(422, 'Kata sandi salah.', ['password' => 'Kata sandi salah.']);
        }

        return $user;
    }
}
