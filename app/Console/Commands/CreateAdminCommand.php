<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\AuditLog;
use App\Domain\UserPolicy;
use App\Repository\UserRepository;
use App\Validation\UserValidator;
use Illuminate\Console\Command;

final class CreateAdminCommand extends Command
{
    protected $signature = 'sijalan:create-admin
        {username : Username akun (3-50 karakter, huruf/angka/titik/garis bawah/tanda hubung)}
        {full_name : Nama lengkap pengguna}
        {--role=Super Admin : Role pengguna (Super Admin atau Admin)}
        {--password= : Kata sandi (akan diminta interaktif bila dikosongkan)}';

    protected $description = 'Membuat akun Super Admin atau Admin baru untuk SI-JALAN';

    public function handle(UserRepository $repo): int
    {
        $username = (string) $this->argument('username');
        $fullName = (string) $this->argument('full_name');
        $role = (string) $this->option('role');
        $password = (string) ($this->option('password') ?: $this->secret('Kata sandi (min. 12 karakter, huruf besar/kecil & angka)'));

        try {
            $data = UserValidator::validateCreate([
                'username' => $username,
                'full_name' => $fullName,
                'role' => $role,
                'password' => $password,
                'is_active' => true,
            ]);
        } catch (\Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        if ($repo->findByUsername($data['username'])) {
            $this->error("Username '{$data['username']}' sudah digunakan.");

            return self::FAILURE;
        }

        $id = $repo->create($data, password_hash($data['password'], PASSWORD_DEFAULT), null);
        AuditLog::recordWithoutSession(
            'artisan-cli',
            UserPolicy::ROLE_SUPER_ADMIN,
            'tambah',
            'pengguna',
            (string) $id,
            'berhasil',
            null,
            ['username' => $data['username'], 'role' => $data['role']],
        );

        $this->info("Akun {$data['role']} '{$data['username']}' (ID {$id}) berhasil dibuat.");

        return self::SUCCESS;
    }
}
