<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use App\Domain\UserPolicy;
use App\HttpException;
use PDO;

final class UserRepository
{
    private const SELECT = 'SELECT u.id, u.username, u.full_name, u.role, u.is_active,
        u.must_change_password, u.last_login_at, u.created_by, c.username AS created_by_username,
        u.created_at, u.updated_at
        FROM users u
        LEFT JOIN users c ON c.id = u.created_by';

    /** @param array{q?: string, status?: string, role?: string} $filter */
    public function all(array $filter = []): array
    {
        $where = [];
        $params = [];

        $q = trim((string) ($filter['q'] ?? ''));
        if ($q !== '') {
            $where[] = '(u.username LIKE ? OR u.full_name LIKE ?)';
            $like = '%'.$q.'%';
            $params[] = $like;
            $params[] = $like;
        }

        $status = strtolower(trim((string) ($filter['status'] ?? '')));
        if ($status === 'aktif' || $status === '1') {
            $where[] = 'u.is_active = 1';
        } elseif ($status === 'nonaktif' || $status === '0') {
            $where[] = 'u.is_active = 0';
        }

        $role = trim((string) ($filter['role'] ?? ''));
        if ($role === UserPolicy::ROLE_SUPER_ADMIN || $role === UserPolicy::ROLE_ADMIN) {
            $where[] = 'u.role = ?';
            $params[] = $role;
        }

        $sql = self::SELECT
            .($where ? ' WHERE '.implode(' AND ', $where) : '')
            ." ORDER BY (u.role = 'Super Admin') DESC, u.username ASC, u.id ASC";

        $st = Database::pdo()->prepare($sql);
        $st->execute($params);

        return array_map([self::class, 'hydrate'], $st->fetchAll());
    }

    public function find(int $id): ?array
    {
        $st = Database::pdo()->prepare(self::SELECT.' WHERE u.id = ?');
        $st->execute([$id]);
        $row = $st->fetch();

        return $row ? self::hydrate($row) : null;
    }

    public function findByUsername(string $username): ?array
    {
        $st = Database::pdo()->prepare(self::SELECT.' WHERE u.username = ?');
        $st->execute([$username]);
        $row = $st->fetch();

        return $row ? self::hydrate($row) : null;
    }

    public function create(array $d, string $passwordHash, ?int $createdBy): int
    {
        $pdo = Database::pdo();
        $pdo->prepare(
            'INSERT INTO users (username, full_name, password_hash, password_version, must_change_password, role, is_active, created_by)
             VALUES (:username, :full_name, :password_hash, 1, :must_change_password, :role, :is_active, :created_by)'
        )->execute([
            ':username' => $d['username'],
            ':full_name' => $d['full_name'],
            ':password_hash' => $passwordHash,
            ':must_change_password' => $d['must_change_password'] ? 1 : 0,
            ':role' => $d['role'],
            ':is_active' => $d['is_active'] ? 1 : 0,
            ':created_by' => $createdBy,
        ]);

        return (int) $pdo->lastInsertId();
    }

    /** @return array{before: array, after: array} */
    public function updateGuarded(int $id, array $d, array $actor): array
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            [$target, $otherActiveSuperAdmins] = $this->lockTargetAndActiveSuperAdmins($pdo, $id);
            UserPolicy::assertCanUpdate($actor, $target, $d['role'], $d['is_active'], $otherActiveSuperAdmins);

            $pdo->prepare(
                'UPDATE users SET username = :username, full_name = :full_name, role = :role, is_active = :is_active
                 WHERE id = :id'
            )->execute([
                ':id' => $id,
                ':username' => $d['username'],
                ':full_name' => $d['full_name'],
                ':role' => $d['role'],
                ':is_active' => $d['is_active'] ? 1 : 0,
            ]);

            $after = $this->find($id) ?? throw new HttpException(404, 'Pengguna tidak ditemukan.');
            $pdo->commit();

            return ['before' => $target, 'after' => $after];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /** @return array{before: array, after: array} */
    public function updateStatusGuarded(int $id, bool $isActive, array $actor): array
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            [$target, $otherActiveSuperAdmins] = $this->lockTargetAndActiveSuperAdmins($pdo, $id);
            UserPolicy::assertCanChangeStatus($actor, $target, $isActive, $otherActiveSuperAdmins);

            $pdo->prepare('UPDATE users SET is_active = ? WHERE id = ?')
                ->execute([$isActive ? 1 : 0, $id]);

            $after = $this->find($id) ?? throw new HttpException(404, 'Pengguna tidak ditemukan.');
            $pdo->commit();

            return ['before' => $target, 'after' => $after];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public function deleteGuarded(int $id, array $actor): array
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            [$target, $otherActiveSuperAdmins] = $this->lockTargetAndActiveSuperAdmins($pdo, $id);
            UserPolicy::assertCanDelete($actor, $target, $otherActiveSuperAdmins);

            $st = $pdo->prepare('DELETE FROM users WHERE id = ?');
            $st->execute([$id]);
            if ($st->rowCount() === 0) {
                throw new HttpException(404, 'Pengguna tidak ditemukan.');
            }

            $pdo->commit();

            return $target;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /** @return array{before: array, after: array} */
    public function resetPasswordGuarded(int $id, string $passwordHash, array $actor): array
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            [$target] = $this->lockTargetAndActiveSuperAdmins($pdo, $id);
            UserPolicy::assertCanResetPassword($actor, $target);

            $pdo->prepare(
                'UPDATE users
                 SET password_hash = ?, password_version = password_version + 1, must_change_password = 1
                 WHERE id = ?'
            )->execute([$passwordHash, $id]);

            $after = $this->find($id) ?? throw new HttpException(404, 'Pengguna tidak ditemukan.');
            $pdo->commit();

            return ['before' => $target, 'after' => $after];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Mengubah kata sandi milik pengguna sendiri dalam satu transaksi.
     * Mengembalikan password_version terbaru agar sesi pemanggil dapat diperbarui
     * sementara sesi lama di perangkat lain otomatis batal.
     */
    public function changeOwnPassword(int $id, string $currentPassword, string $newPasswordHash): int
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $st = $pdo->prepare(
                'SELECT id, password_hash, password_version, is_active FROM users WHERE id = ? FOR UPDATE'
            );
            $st->execute([$id]);
            $row = $st->fetch();

            if (! $row || ! (bool) $row['is_active']) {
                throw new HttpException(401, 'Silakan login terlebih dahulu.');
            }
            if (! password_verify($currentPassword, (string) $row['password_hash'])) {
                throw new HttpException(422, 'Data tidak valid.', [
                    'current_password' => 'Kata sandi saat ini salah.',
                ]);
            }

            $newVersion = (int) $row['password_version'] + 1;
            $pdo->prepare(
                'UPDATE users
                 SET password_hash = ?, password_version = ?, must_change_password = 0
                 WHERE id = ?'
            )->execute([$newPasswordHash, $newVersion, $id]);

            $pdo->commit();

            return $newVersion;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Mengunci baris target dan seluruh Super Admin aktif dalam urutan ID deterministik
     * untuk mencegah deadlock dan race condition pada perlindungan Super Admin terakhir.
     *
     * @return array{0: array, 1: int} [target terhidrasi, jumlah Super Admin aktif lain]
     */
    private function lockTargetAndActiveSuperAdmins(PDO $pdo, int $targetId): array
    {
        $st = $pdo->prepare(
            "SELECT id, username, full_name, role, is_active,
                    must_change_password, last_login_at, created_by, created_at, updated_at
             FROM users
             WHERE id = ? OR (role = 'Super Admin' AND is_active = 1)
             ORDER BY id ASC
             FOR UPDATE"
        );
        $st->execute([$targetId]);
        $rows = $st->fetchAll();

        $target = null;
        $otherActiveSuperAdmins = 0;

        foreach ($rows as $row) {
            if ((int) $row['id'] === $targetId) {
                $target = self::hydrate($row);
            } elseif ($row['role'] === UserPolicy::ROLE_SUPER_ADMIN && (bool) $row['is_active']) {
                $otherActiveSuperAdmins++;
            }
        }

        if ($target === null) {
            throw new HttpException(404, 'Pengguna tidak ditemukan.');
        }

        return [$target, $otherActiveSuperAdmins];
    }

    private static function hydrate(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'username' => $r['username'],
            'full_name' => $r['full_name'],
            'role' => $r['role'],
            'is_active' => (bool) $r['is_active'],
            'must_change_password' => (bool) $r['must_change_password'],
            'last_login_at' => $r['last_login_at'],
            'created_by' => $r['created_by'] === null ? null : (int) $r['created_by'],
            'created_by_username' => $r['created_by_username'] ?? null,
            'created_at' => $r['created_at'],
            'updated_at' => $r['updated_at'],
        ];
    }
}
