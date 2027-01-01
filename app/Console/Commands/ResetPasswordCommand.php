<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\AuditLog;
use App\Domain\UserPolicy;
use App\Repository\UserRepository;
use App\Validation\UserValidator;
use Illuminate\Console\Command;

final class ResetPasswordCommand extends Command
{
    protected $signature = 'sijalan:reset-password
        {username : Username akun yang akan direset kata sandinya}
        {--password= : Kata sandi baru (kosongkan untuk generate otomatis)}';

    protected $description = 'Mereset kata sandi pengguna secara darurat melalui Artisan CLI';

    public function handle(UserRepository $repo): int
    {
        $username = strtolower(trim((string) $this->argument('username')));
        $user = $repo->findByUsername($username);
        if (! $user) {
            $this->error("Pengguna '{$username}' tidak ditemukan.");

            return self::FAILURE;
        }

        $newPass = (string) ($this->option('password') ?: UserValidator::generateTemporaryPassword());
        $passErr = UserValidator::validatePassword($newPass);
        if ($passErr !== null) {
            $this->error($passErr);

            return self::FAILURE;
        }

        $actor = ['id' => 0, 'username' => 'artisan-cli', 'role' => UserPolicy::ROLE_SUPER_ADMIN];
        $repo->resetPasswordGuarded((int) $user['id'], password_hash($newPass, PASSWORD_DEFAULT), $actor);
        AuditLog::recordWithoutSession(
            'artisan-cli',
            UserPolicy::ROLE_SUPER_ADMIN,
            'reset_password',
            'pengguna',
            (string) $user['id'],
            'berhasil',
        );

        $this->info("Kata sandi untuk '{$username}' berhasil direset. Pengguna wajib mengganti kata sandi saat login berikutnya.");
        if (! $this->option('password')) {
            $this->line("Kata sandi sementara: {$newPass}");
        }

        return self::SUCCESS;
    }
}
