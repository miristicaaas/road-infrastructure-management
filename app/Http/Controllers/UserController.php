<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Domain\UserPolicy;
use App\Http;
use App\HttpException;
use App\Repository\UserRepository;
use App\Validation\UserValidator;

final class UserController extends Controller
{
    public function __construct(private UserRepository $repo = new UserRepository) {}

    public function index(): array
    {
        Auth::require(UserPolicy::ROLE_SUPER_ADMIN);

        return ['data' => $this->repo->all([
            'q' => (string) (request()->query()['q'] ?? ''),
            'status' => (string) (request()->query()['status'] ?? ''),
            'role' => (string) (request()->query()['role'] ?? ''),
        ])];
    }

    public function show(int|string $id): array
    {
        $id = (int) $id;
        Auth::require(UserPolicy::ROLE_SUPER_ADMIN);

        return ['data' => $this->findOrFail($id)];
    }

    public function store(): array
    {
        $actor = Auth::require(UserPolicy::ROLE_SUPER_ADMIN);
        $data = UserValidator::validateCreate(Http::body());

        if ($this->repo->findByUsername($data['username'])) {
            AuditLog::record('tambah', 'pengguna', $data['username'], null, ['alasan' => 'username_duplikat'], 'gagal', $actor);
            throw new HttpException(409, 'Username sudah digunakan.');
        }

        $passwordHash = password_hash($data['password'], PASSWORD_DEFAULT);
        try {
            $id = $this->repo->create($data, $passwordHash, (int) $actor['id']);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                AuditLog::record('tambah', 'pengguna', $data['username'], null, ['alasan' => 'username_duplikat'], 'gagal', $actor);
                throw new HttpException(409, 'Username sudah digunakan.');
            }
            throw $e;
        }

        $after = $this->findOrFail($id);
        AuditLog::record('tambah', 'pengguna', (string) $id, null, $after, 'berhasil', $actor);

        return ['data' => $after];
    }

    public function update(int|string $id): array
    {
        $id = (int) $id;
        $actor = Auth::require(UserPolicy::ROLE_SUPER_ADMIN);
        $existing = $this->findOrFail($id);

        $in = Http::body();
        if (! array_key_exists('username', $in)) {
            $in['username'] = $existing['username'];
        }
        if (! array_key_exists('is_active', $in)) {
            $in['is_active'] = $existing['is_active'];
        }

        $data = UserValidator::validateUpdate($in);
        try {
            $result = $this->repo->updateGuarded($id, $data, $actor);
        } catch (HttpException $e) {
            AuditLog::record('ubah', 'pengguna', (string) $id, null, ['alasan' => $e->getMessage()], 'gagal', $actor);
            throw $e;
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                AuditLog::record('ubah', 'pengguna', (string) $id, null, ['alasan' => 'username_duplikat'], 'gagal', $actor);
                throw new HttpException(409, 'Username sudah digunakan.');
            }
            throw $e;
        }

        AuditLog::record('ubah', 'pengguna', (string) $id, $result['before'], $result['after'], 'berhasil', $actor);

        return ['data' => $result['after']];
    }

    public function destroy(int|string $id): array
    {
        $id = (int) $id;
        $actor = Auth::require(UserPolicy::ROLE_SUPER_ADMIN);
        try {
            $before = $this->repo->deleteGuarded($id, $actor);
        } catch (HttpException $e) {
            AuditLog::record('hapus', 'pengguna', (string) $id, null, ['alasan' => $e->getMessage()], 'gagal', $actor);
            throw $e;
        }
        AuditLog::record('hapus', 'pengguna', (string) $id, $before, null, 'berhasil', $actor);

        return ['ok' => true];
    }

    public function updateStatus(int|string $id): array
    {
        $id = (int) $id;
        $actor = Auth::require(UserPolicy::ROLE_SUPER_ADMIN);
        $isActive = UserValidator::validateStatus(Http::body());
        $action = $isActive ? 'aktifkan' : 'nonaktifkan';
        try {
            $result = $this->repo->updateStatusGuarded($id, $isActive, $actor);
        } catch (HttpException $e) {
            AuditLog::record($action, 'pengguna', (string) $id, null, ['alasan' => $e->getMessage()], 'gagal', $actor);
            throw $e;
        }
        AuditLog::record($action, 'pengguna', (string) $id, $result['before'], $result['after'], 'berhasil', $actor);

        return ['data' => $result['after']];
    }

    public function resetPassword(int|string $id): array
    {
        $id = (int) $id;
        $actor = Auth::require(UserPolicy::ROLE_SUPER_ADMIN);
        $tempPassword = UserValidator::generateTemporaryPassword();
        $passwordHash = password_hash($tempPassword, PASSWORD_DEFAULT);
        try {
            $result = $this->repo->resetPasswordGuarded($id, $passwordHash, $actor);
        } catch (HttpException $e) {
            AuditLog::record('reset_password', 'pengguna', (string) $id, null, ['alasan' => $e->getMessage()], 'gagal', $actor);
            throw $e;
        }
        AuditLog::record('reset_password', 'pengguna', (string) $id, $result['before'], $result['after'], 'berhasil', $actor);

        return [
            'data' => $result['after'],
            'temporary_password' => $tempPassword,
        ];
    }

    private function findOrFail(int $id): array
    {
        return $this->repo->find($id) ?? throw new HttpException(404, 'Pengguna tidak ditemukan.');
    }
}
