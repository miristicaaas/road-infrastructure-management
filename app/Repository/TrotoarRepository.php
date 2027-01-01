<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;

final class TrotoarRepository
{
    private const SELECT = 'SELECT tahun, no, jalan, kecamatan, kegiatan, nilai, pelaksana, panjang_m AS panjang, lebar, kondisi FROM trotoar';

    public function all(array $filter = []): array
    {
        [$whereSql, $args] = $this->buildWhere($filter);
        $orderSql = $this->orderClause($filter['sort'] ?? 'tahun', $filter['dir'] ?? 'desc');
        $st = Database::pdo()->prepare(self::SELECT.$whereSql.$orderSql);
        $st->execute($args);

        return array_map([self::class, 'hydrate'], $st->fetchAll());
    }

    /**
     * @return array{data: list<array>, total: int, page: int, per_page: int, total_pages: int}
     */
    public function paginate(array $filter = [], int $page = 1, int $perPage = 50): array
    {
        $page = max(1, $page);
        $perPage = max(1, min(200, $perPage));
        [$whereSql, $args] = $this->buildWhere($filter);
        $orderSql = $this->orderClause($filter['sort'] ?? 'tahun', $filter['dir'] ?? 'desc');

        $cst = Database::pdo()->prepare('SELECT COUNT(*) FROM trotoar'.$whereSql);
        $cst->execute($args);
        $total = (int) $cst->fetchColumn();
        $totalPages = max(1, (int) ceil($total / $perPage));
        $page = min($page, $totalPages);
        $offset = ($page - 1) * $perPage;

        $st = Database::pdo()->prepare(self::SELECT.$whereSql.$orderSql.' LIMIT ? OFFSET ?');
        foreach ($args as $idx => $val) {
            $st->bindValue($idx + 1, $val);
        }
        $st->bindValue(count($args) + 1, $perPage, \PDO::PARAM_INT);
        $st->bindValue(count($args) + 2, $offset, \PDO::PARAM_INT);
        $st->execute();

        return [
            'data' => array_map([self::class, 'hydrate'], $st->fetchAll()),
            'total' => $total,
            'page' => $page,
            'per_page' => $perPage,
            'total_pages' => $totalPages,
        ];
    }

    public function find(int $year, int $no): ?array
    {
        $st = Database::pdo()->prepare(self::SELECT.' WHERE tahun = ? AND no = ?');
        $st->execute([$year, $no]);
        $row = $st->fetch();

        return $row ? self::hydrate($row) : null;
    }

    /**
     * @param  list<array{tahun: int, no: int}>  $keys
     * @return array<string, array> peta "tahun:no" => baris trotoar
     */
    public function findMany(array $keys): array
    {
        $unique = [];
        foreach ($keys as $pair) {
            $k = $pair['tahun'].':'.$pair['no'];
            $unique[$k] = [(int) $pair['tahun'], (int) $pair['no']];
        }
        if (! $unique) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($unique), '(?, ?)'));
        $args = [];
        foreach ($unique as [$tahun, $no]) {
            $args[] = $tahun;
            $args[] = $no;
        }
        $st = Database::pdo()->prepare(self::SELECT." WHERE (tahun, no) IN ({$placeholders})");
        $st->execute($args);
        $map = [];
        foreach ($st->fetchAll() as $row) {
            $hydrated = self::hydrate($row);
            $map[$hydrated['tahun'].':'.$hydrated['no']] = $hydrated;
        }

        return $map;
    }

    public function create(array $d): void
    {
        Database::pdo()->prepare(
            'INSERT INTO trotoar (tahun, no, jalan, kecamatan, kegiatan, nilai, pelaksana, panjang_m, lebar, kondisi)
             VALUES (:tahun, :no, :jalan, :kecamatan, :kegiatan, :nilai, :pelaksana, :panjang, :lebar, :kondisi)'
        )->execute(self::params($d));
    }

    public function update(int $year, int $no, array $d): void
    {
        Database::pdo()->prepare(
            'UPDATE trotoar SET jalan = :jalan, kecamatan = :kecamatan, kegiatan = :kegiatan,
             nilai = :nilai, pelaksana = :pelaksana, panjang_m = :panjang, lebar = :lebar, kondisi = :kondisi
             WHERE tahun = :tahun AND no = :no'
        )->execute([':tahun' => $year, ':no' => $no] + self::params($d));
    }

    public function relationCounts(int $year, int $no): array
    {
        $pdo = Database::pdo();
        $riw = $pdo->prepare("SELECT COUNT(*) FROM riwayat WHERE objek = 'trotoar' AND trotoar_tahun = ? AND trotoar_no = ?");
        $riw->execute([$year, $no]);
        $dok = $pdo->prepare("SELECT COUNT(*) FROM dokumen WHERE objek = 'trotoar' AND trotoar_tahun = ? AND trotoar_no = ?");
        $dok->execute([$year, $no]);

        return [
            'riwayat' => (int) $riw->fetchColumn(),
            'dokumen' => (int) $dok->fetchColumn(),
        ];
    }

    public function delete(int $year, int $no): bool
    {
        $st = Database::pdo()->prepare('DELETE FROM trotoar WHERE tahun = ? AND no = ?');
        $st->execute([$year, $no]);

        return $st->rowCount() > 0;
    }

    /** @param list<array> $items */
    public function upsertBatch(array $items): void
    {
        $pdo = Database::pdo();
        $insert = $pdo->prepare(
            'INSERT INTO trotoar (tahun, no, jalan, kecamatan, kegiatan, nilai, pelaksana, panjang_m, lebar, kondisi)
             VALUES (:tahun, :no, :jalan, :kecamatan, :kegiatan, :nilai, :pelaksana, :panjang, :lebar, :kondisi)
             ON DUPLICATE KEY UPDATE jalan = VALUES(jalan), kecamatan = VALUES(kecamatan), kegiatan = VALUES(kegiatan),
             nilai = VALUES(nilai), pelaksana = VALUES(pelaksana), panjang_m = VALUES(panjang_m), lebar = VALUES(lebar),
             kondisi = VALUES(kondisi)'
        );
        $pdo->beginTransaction();
        try {
            foreach ($items as $item) {
                $insert->execute([
                    ':tahun' => $item['tahun'], ':no' => $item['no'], ':jalan' => $item['jalan'],
                    ':kecamatan' => $item['kecamatan'], ':kegiatan' => $item['kegiatan'],
                    ':nilai' => $item['nilai'], ':pelaksana' => $item['pelaksana'],
                    ':panjang' => $item['panjang'], ':lebar' => $item['lebar'],
                    ':kondisi' => (int) ($item['kondisi'] ?? 0),
                ]);
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /** @return array{0: string, 1: list<mixed>} */
    private function buildWhere(array $filter): array
    {
        $where = [];
        $args = [];
        if (! empty($filter['tahun'])) {
            $where[] = 'tahun = ?';
            $args[] = (int) $filter['tahun'];
        }
        if (! empty($filter['kecamatan'])) {
            $where[] = 'kecamatan = ?';
            $args[] = $filter['kecamatan'];
        }
        if (isset($filter['kondisi']) && $filter['kondisi'] !== '' && ctype_digit((string) $filter['kondisi'])) {
            $where[] = 'kondisi = ?';
            $args[] = (int) $filter['kondisi'];
        }
        $q = trim((string) ($filter['q'] ?? ''));
        if ($q !== '') {
            $like = '%'.$q.'%';
            $where[] = '(LOWER(jalan) LIKE LOWER(?) OR LOWER(kegiatan) LIKE LOWER(?) OR LOWER(kecamatan) LIKE LOWER(?))';
            array_push($args, $like, $like, $like);
        }

        return [$where ? ' WHERE '.implode(' AND ', $where) : '', $args];
    }

    private function orderClause(string $sort, string $dir): string
    {
        $direction = strtolower($dir) === 'asc' ? 'ASC' : 'DESC';

        return match ($sort) {
            'no' => " ORDER BY no {$direction}, tahun DESC",
            'jalan' => " ORDER BY jalan {$direction}, tahun DESC, no ASC",
            'kecamatan' => " ORDER BY kecamatan {$direction}, tahun DESC, no ASC",
            'panjang' => " ORDER BY panjang_m {$direction}, tahun DESC, no ASC",
            'kondisi' => " ORDER BY kondisi {$direction}, tahun DESC, no ASC",
            default => " ORDER BY tahun {$direction}, no ASC",
        };
    }

    private static function params(array $d): array
    {
        return [
            ':tahun' => $d['tahun'], ':no' => $d['no'], ':jalan' => $d['jalan'],
            ':kecamatan' => $d['kecamatan'], ':kegiatan' => $d['kegiatan'],
            ':nilai' => $d['nilai'], ':pelaksana' => $d['pelaksana'],
            ':panjang' => $d['panjang'], ':lebar' => $d['lebar'],
            ':kondisi' => (int) ($d['kondisi'] ?? 0),
        ];
    }

    private static function hydrate(array $r): array
    {
        return [
            'tahun' => (int) $r['tahun'],
            'no' => (int) $r['no'],
            'jalan' => (string) $r['jalan'],
            'kecamatan' => (string) $r['kecamatan'],
            'kegiatan' => (string) $r['kegiatan'],
            'nilai' => $r['nilai'] === null ? null : (int) $r['nilai'],
            'pelaksana' => (string) ($r['pelaksana'] ?? ''),
            'panjang' => $r['panjang'] === null ? null : (float) $r['panjang'],
            'lebar' => (string) ($r['lebar'] ?? ''),
            'kondisi' => max(0, min(3, (int) ($r['kondisi'] ?? 0))),
        ];
    }
}
