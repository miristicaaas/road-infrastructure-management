<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Database;
use App\Support\Wilayah;
use Illuminate\Console\Command;
use Throwable;

/** Pemeriksaan cepat sebelum aplikasi dibuka untuk umum. Keluar dengan kode 1 bila ada yang wajib diperbaiki. */
final class PeriksaKeamananCommand extends Command
{
    protected $signature = 'sijalan:periksa-keamanan';

    protected $description = 'Memeriksa konfigurasi yang berisiko sebelum aplikasi dipakai di server';

    private int $gagal = 0;

    public function handle(): int
    {
        $produksi = app()->environment('production');
        $koneksi = (array) config('database.connections.'.config('database.default'));

        $this->nilai((string) config('app.key') !== '', 'APP_KEY terisi', 'Jalankan: php artisan key:generate');
        $this->nilai(! config('app.debug'), 'APP_DEBUG nonaktif', 'Ubah APP_DEBUG=false; mode debug membocorkan isi konfigurasi.');
        $this->nilai($produksi, 'APP_ENV=production', 'Ubah APP_ENV=production di server.');
        $this->nilai(str_starts_with((string) config('app.url'), 'https://'), 'APP_URL memakai HTTPS', 'Pasang sertifikat TLS, lalu isi APP_URL dengan https://.');
        $this->nilai((bool) config('session.secure'), 'Cookie sesi khusus HTTPS', 'Hapus SESSION_SECURE_COOKIE=false dari .env.');
        $this->nilai((bool) config('session.http_only'), 'Cookie sesi tidak terbaca JavaScript', 'Hapus SESSION_HTTP_ONLY dari .env.');
        $this->nilai(($koneksi['username'] ?? '') !== 'root', 'Database tidak memakai root', 'Terapkan database/sql/hak_akses_aplikasi.sql dan pakai akun si_jalan_app.');
        $this->nilai(strlen((string) ($koneksi['password'] ?? '')) >= 12, 'Kata sandi database minimal 12 karakter', 'Ganti kata sandi akun database.');
        $this->nilai(Wilayah::kode() !== '99.99', 'WILAYAH_* sudah disesuaikan', 'Isi variabel WILAYAH_* di .env.', false);

        try {
            $pdo = Database::pdo();
            $tanpa2fa = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'Super Admin' AND is_active = 1 AND totp_aktif_pada IS NULL")->fetchColumn();
            $this->nilai($tanpa2fa === 0, 'Semua Super Admin memakai verifikasi dua langkah', "{$tanpa2fa} akun belum mengaktifkannya di menu Akun Saya.", false);
            $this->nilai(! $this->bisaUbahAudit($pdo), 'Log aktivitas tidak bisa diubah aplikasi', 'Terapkan database/sql/hak_akses_aplikasi.sql.');
        } catch (Throwable $e) {
            $this->nilai(false, 'Database dapat dibaca', $e->getMessage());
        }

        $this->newLine();
        if ($this->gagal > 0) {
            $this->error("{$this->gagal} hal wajib diperbaiki sebelum aplikasi dibuka untuk umum.");

            return self::FAILURE;
        }
        $this->info('Konfigurasi wajib sudah aman. Jalankan juga `composer audit` secara berkala.');

        return self::SUCCESS;
    }

    private function nilai(bool $lulus, string $nama, string $saran, bool $wajib = true): void
    {
        if ($lulus) {
            $this->line("  <info>AMAN</info>    {$nama}");

            return;
        }
        if ($wajib) {
            $this->gagal++;
        }
        $this->line(($wajib ? '  <error>BAHAYA</error>  ' : '  <comment>SARAN</comment>   ').$nama);
        $this->line("          {$saran}");
    }

    /** DELETE tanpa baris yang cocok: tidak mengubah data, tetapi ditolak bila akun tidak berhak. */
    private function bisaUbahAudit(\PDO $pdo): bool
    {
        try {
            $pdo->exec('DELETE FROM audit_log WHERE 1 = 0');

            return true;
        } catch (\PDOException) {
            return false;
        }
    }
}
