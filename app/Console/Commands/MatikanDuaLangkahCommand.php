<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\AuditLog;
use App\Domain\UserPolicy;
use App\Repository\DuaLangkahRepository;
use App\Repository\UserRepository;
use Illuminate\Console\Command;

final class MatikanDuaLangkahCommand extends Command
{
    protected $signature = 'sijalan:matikan-2fa {username : Akun yang kehilangan ponsel dan kode pemulihan}';

    protected $description = 'Mematikan verifikasi dua langkah sebuah akun secara darurat';

    public function handle(UserRepository $pengguna, DuaLangkahRepository $duaLangkah): int
    {
        $username = trim((string) $this->argument('username'));
        $user = $pengguna->findByUsername($username);
        if (! $user) {
            $this->error("Pengguna '{$username}' tidak ditemukan.");

            return self::FAILURE;
        }

        $duaLangkah->matikan((int) $user['id']);
        AuditLog::recordWithoutSession('artisan-cli', UserPolicy::ROLE_SUPER_ADMIN, 'matikan_2fa', 'pengguna', (string) $user['id'], 'berhasil');
        $this->info("Verifikasi dua langkah '{$username}' dimatikan. Minta pengguna mengaktifkannya kembali.");

        return self::SUCCESS;
    }
}
