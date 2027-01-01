<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use PDO;

final class AuditLogRepository
{
    public function record(
        ?int $userId,
        string $username,
        ?string $role,
        string $action,
        string $entity,
        string $key,
        string $result,
        ?array $before,
        ?array $after,
        string $ip,
    ): void {
        Database::pdo()->prepare(
            'INSERT INTO audit_log (user_id, username, role, aksi, entitas, kunci, hasil, sebelum, sesudah, ip)
             VALUES (:user_id, :username, :role, :aksi, :entitas, :kunci, :hasil, :sebelum, :sesudah, :ip)'
        )->execute([
            ':user_id' => $userId,
            ':username' => $username,
            ':role' => $role,
            ':aksi' => $action,
            ':entitas' => $entity,
            ':kunci' => $key,
            ':hasil' => $result,
            ':sebelum' => $before === null ? null : json_encode($before, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ':sesudah' => $after === null ? null : json_encode($after, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ':ip' => $ip,
        ]);
    }

    /**
     * Mengambil catatan audit log berpaginasi dengan filter lengkap.
     *
     * @param array{
     *   user_id?: ?int,
     *   pengguna?: string,
     *   aksi?: string,
     *   entitas?: string,
     *   kunci?: string,
     *   hasil?: string,
     *   dari?: ?string,
     *   sampai?: ?string,
     *   page?: int,
     *   per_page?: int
     * } $filter
     * @return array{
     *   items: list<array>,
     *   pagination: array{page: int, per_page: int, total: int, total_pages: int}
     * }
     */
    public function paginate(array $filter = []): array
    {
        $where = [];
        $params = [];

        if (isset($filter['user_id']) && $filter['user_id'] !== null) {
            $where[] = 'user_id = ?';
            $params[] = [(int) $filter['user_id'], PDO::PARAM_INT];
        }

        $pengguna = trim((string) ($filter['pengguna'] ?? ''));
        if ($pengguna !== '') {
            $where[] = 'username LIKE ?';
            $params[] = ['%'.$pengguna.'%', PDO::PARAM_STR];
        }

        $aksi = trim((string) ($filter['aksi'] ?? ''));
        if ($aksi !== '') {
            $where[] = 'aksi = ?';
            $params[] = [$aksi, PDO::PARAM_STR];
        }

        $entitas = trim((string) ($filter['entitas'] ?? ''));
        if ($entitas !== '') {
            $where[] = 'entitas = ?';
            $params[] = [$entitas, PDO::PARAM_STR];
        }

        $kunci = trim((string) ($filter['kunci'] ?? ''));
        if ($kunci !== '') {
            $where[] = 'kunci = ?';
            $params[] = [$kunci, PDO::PARAM_STR];
        }

        $hasil = trim((string) ($filter['hasil'] ?? ''));
        if ($hasil !== '') {
            $where[] = 'hasil = ?';
            $params[] = [$hasil, PDO::PARAM_STR];
        }

        $dari = $filter['dari'] ?? null;
        if (is_string($dari) && $dari !== '') {
            $where[] = 'dibuat_pada >= ?';
            $params[] = [$dari.' 00:00:00', PDO::PARAM_STR];
        }

        $sampai = $filter['sampai'] ?? null;
        if (is_string($sampai) && $sampai !== '') {
            $where[] = 'dibuat_pada <= ?';
            $params[] = [$sampai.' 23:59:59', PDO::PARAM_STR];
        }

        $whereSql = $where ? ' WHERE '.implode(' AND ', $where) : '';
        $pdo = Database::pdo();

        $countSt = $pdo->prepare('SELECT COUNT(*) FROM audit_log'.$whereSql);
        foreach ($params as $idx => [$val, $type]) {
            $countSt->bindValue($idx + 1, $val, $type);
        }
        $countSt->execute();
        $total = (int) $countSt->fetchColumn();

        $perPage = max(1, min(500, (int) ($filter['per_page'] ?? 25)));
        $totalPages = max(1, (int) ceil($total / $perPage));
        $page = max(1, min($totalPages, (int) ($filter['page'] ?? 1)));
        $offset = ($page - 1) * $perPage;

        $sql = 'SELECT id, user_id, username, role, aksi, entitas, kunci, hasil, sebelum, sesudah, ip, dibuat_pada
                FROM audit_log'
            .$whereSql
            .' ORDER BY dibuat_pada DESC, id DESC LIMIT ? OFFSET ?';

        $st = $pdo->prepare($sql);
        $pos = 1;
        foreach ($params as [$val, $type]) {
            $st->bindValue($pos++, $val, $type);
        }
        $st->bindValue($pos++, $perPage, PDO::PARAM_INT);
        $st->bindValue($pos, $offset, PDO::PARAM_INT);
        $st->execute();

        $items = array_map([self::class, 'hydrate'], $st->fetchAll());

        return [
            'items' => $items,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => $totalPages,
            ],
        ];
    }

    /** Daftar nilai unik aksi, entitas, dan hasil untuk mengisi pilihan filter. */
    public function filterOptions(?int $onlyUserId = null): array
    {
        $pdo = Database::pdo();
        $where = $onlyUserId !== null ? ' WHERE user_id = ?' : '';

        $fetchDistinct = static function (string $col) use ($pdo, $where, $onlyUserId): array {
            $st = $pdo->prepare("SELECT DISTINCT {$col} FROM audit_log{$where} ORDER BY {$col} ASC");
            if ($onlyUserId !== null) {
                $st->bindValue(1, $onlyUserId, PDO::PARAM_INT);
            }
            $st->execute();

            return array_values(array_filter($st->fetchAll(PDO::FETCH_COLUMN), static fn ($v) => $v !== null && $v !== ''));
        };

        return [
            'aksi' => $fetchDistinct('aksi'),
            'entitas' => $fetchDistinct('entitas'),
            'hasil' => $fetchDistinct('hasil'),
        ];
    }

    private static function hydrate(array $row): array
    {
        $row['id'] = (int) $row['id'];
        $row['user_id'] = $row['user_id'] === null ? null : (int) $row['user_id'];
        $row['role'] = $row['role'] ?? null;
        $row['hasil'] = $row['hasil'] ?? 'berhasil';
        foreach (['sebelum', 'sesudah'] as $field) {
            $row[$field] = $row[$field] === null
                ? null
                : json_decode($row[$field], true, 512, JSON_THROW_ON_ERROR);
        }

        return $row;
    }
}
