<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use App\Domain\KategoriDokumen;

final class DokumenRepository
{
    private const SELECT = "SELECT d.id, d.objek, d.ruas_id, d.jembatan_no, d.trotoar_tahun, d.trotoar_no,
        d.riwayat_id, d.kategori, d.judul, d.nomor, d.tanggal, d.keterangan, d.url,
        d.file_nama, d.file_tipe, d.file_ukuran, (d.file_path IS NOT NULL) AS punya_berkas,
        COALESCE(r.nama, j.nama, t.jalan) AS objek_nama,
        COALESCE(r.kecamatan, j.kecamatan, t.kecamatan) AS kecamatan,
        CASE WHEN w.id IS NULL THEN NULL
             ELSE CONCAT(w.tahun, ' · ', w.jenis, IF(w.lokasi <> '', CONCAT(' · ', w.lokasi), '')) END AS riwayat_label
        FROM dokumen d
        LEFT JOIN ruas r ON r.id = d.ruas_id
        LEFT JOIN jembatan j ON j.no = d.jembatan_no
        LEFT JOIN trotoar t ON t.tahun = d.trotoar_tahun AND t.no = d.trotoar_no
        LEFT JOIN riwayat w ON w.id = d.riwayat_id";

    /**
     * @param array{
     *   objek?: string,
     *   ref?: string,
     *   kategori?: string,
     *   tahun?: int|string,
     *   q?: string,
     *   sort?: string,
     *   dir?: string
     * } $filter
     */
    public function all(array $filter = []): array
    {
        [$whereSql, $args] = $this->buildWhere($filter);
        $orderSql = $this->orderClause($filter['sort'] ?? 'tanggal', $filter['dir'] ?? 'desc');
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
        $orderSql = $this->orderClause($filter['sort'] ?? 'tanggal', $filter['dir'] ?? 'desc');

        $countSql = 'SELECT COUNT(*) FROM dokumen d
            LEFT JOIN ruas r ON r.id = d.ruas_id
            LEFT JOIN jembatan j ON j.no = d.jembatan_no
            LEFT JOIN trotoar t ON t.tahun = d.trotoar_tahun AND t.no = d.trotoar_no'.$whereSql;
        $cst = Database::pdo()->prepare($countSql);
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

    public function find(int $id): ?array
    {
        $st = Database::pdo()->prepare(self::SELECT.' WHERE d.id = ?');
        $st->execute([$id]);
        $row = $st->fetch();

        return $row ? self::hydrate($row) : null;
    }

    /** @return list<string> kategori bawaan dan kategori lain yang sudah dipakai dokumen */
    public function kategori(): array
    {
        $terpakai = Database::pdo()->query('SELECT DISTINCT kategori FROM dokumen')->fetchAll(\PDO::FETCH_COLUMN);

        return KategoriDokumen::gabung(array_map('strval', $terpakai));
    }

    public function filePath(int $id): ?string
    {
        $st = Database::pdo()->prepare('SELECT file_path FROM dokumen WHERE id = ?');
        $st->execute([$id]);

        return $st->fetchColumn() ?: null;
    }

    public function create(array $d, ?array $file): int
    {
        Database::pdo()->prepare(
            'INSERT INTO dokumen (objek, ruas_id, jembatan_no, trotoar_tahun, trotoar_no, riwayat_id, kategori, judul, nomor, tanggal, keterangan, url, file_path, file_nama, file_tipe, file_ukuran)
             VALUES (:objek, :ruas_id, :jembatan_no, :trotoar_tahun, :trotoar_no, :riwayat_id, :kategori, :judul, :nomor, :tanggal, :keterangan, :url, :path, :nama, :tipe, :ukuran)'
        )->execute(self::params($d) + self::fileParams($file));

        return (int) Database::pdo()->lastInsertId();
    }

    /** Bila $file null, berkas lama dipertahankan. */
    public function update(int $id, array $d, ?array $file): void
    {
        $setFile = $file ? ', file_path = :path, file_nama = :nama, file_tipe = :tipe, file_ukuran = :ukuran' : '';
        Database::pdo()->prepare(
            'UPDATE dokumen SET objek = :objek, ruas_id = :ruas_id, jembatan_no = :jembatan_no,
             trotoar_tahun = :trotoar_tahun, trotoar_no = :trotoar_no, riwayat_id = :riwayat_id,
             kategori = :kategori, judul = :judul, nomor = :nomor, tanggal = :tanggal, keterangan = :keterangan, url = :url'
            .$setFile.' WHERE id = :id'
        )->execute([':id' => $id] + self::params($d) + ($file ? self::fileParams($file) : []));
    }

    public function delete(int $id): bool
    {
        $st = Database::pdo()->prepare('DELETE FROM dokumen WHERE id = ?');
        $st->execute([$id]);

        return $st->rowCount() > 0;
    }

    /** @return array{0: string, 1: list<mixed>} */
    private function buildWhere(array $filter): array
    {
        $where = [];
        $args = [];
        if (! empty($filter['objek'])) {
            $where[] = 'd.objek = ?';
            $args[] = $filter['objek'];
            if (isset($filter['ref']) && $filter['ref'] !== '') {
                if ($filter['objek'] === 'ruas') {
                    $where[] = 'd.ruas_id = ?';
                    $args[] = $filter['ref'];
                } elseif ($filter['objek'] === 'jbt') {
                    $where[] = 'd.jembatan_no = ?';
                    $args[] = $filter['ref'];
                } else {
                    [$year, $no] = array_pad(explode(':', $filter['ref'], 2), 2, '');
                    $where[] = 'd.trotoar_tahun = ? AND d.trotoar_no = ?';
                    array_push($args, $year, $no);
                }
            }
        }
        if (! empty($filter['kategori'])) {
            $where[] = 'd.kategori = ?';
            $args[] = $filter['kategori'];
        }
        if (! empty($filter['tahun'])) {
            $where[] = '(YEAR(d.tanggal) = ? OR d.trotoar_tahun = ?)';
            $y = (int) $filter['tahun'];
            array_push($args, $y, $y);
        }
        $q = trim((string) ($filter['q'] ?? ''));
        if ($q !== '') {
            $like = '%'.$q.'%';
            $where[] = "(LOWER(d.judul) LIKE LOWER(?) OR LOWER(d.nomor) LIKE LOWER(?) OR LOWER(COALESCE(r.nama, j.nama, t.jalan, '')) LIKE LOWER(?))";
            array_push($args, $like, $like, $like);
        }

        return [$where ? ' WHERE '.implode(' AND ', $where) : '', $args];
    }

    private function orderClause(string $sort, string $dir): string
    {
        $direction = strtolower($dir) === 'asc' ? 'ASC' : 'DESC';

        return match ($sort) {
            'judul' => " ORDER BY d.judul {$direction}, d.id DESC",
            'kategori' => " ORDER BY d.kategori {$direction}, d.tanggal DESC, d.id DESC",
            'objek' => " ORDER BY objek_nama {$direction}, d.id DESC",
            default => " ORDER BY d.tanggal {$direction}, d.id DESC",
        };
    }

    private static function params(array $d): array
    {
        return [
            ':objek' => $d['objek'],
            ':ruas_id' => $d['ruas_id'],
            ':jembatan_no' => $d['jembatan_no'],
            ':trotoar_tahun' => $d['trotoar_tahun'] ?? null,
            ':trotoar_no' => $d['trotoar_no'] ?? null,
            ':riwayat_id' => $d['riwayat_id'],
            ':kategori' => $d['kategori'],
            ':judul' => $d['judul'],
            ':nomor' => $d['nomor'],
            ':tanggal' => $d['tanggal'],
            ':keterangan' => $d['keterangan'],
            ':url' => $d['url'],
        ];
    }

    private static function fileParams(?array $f): array
    {
        return [
            ':path' => $f['path'] ?? null,
            ':nama' => $f['nama'] ?? null,
            ':tipe' => $f['tipe'] ?? null,
            ':ukuran' => $f['ukuran'] ?? null,
        ];
    }

    private static function hydrate(array $r): array
    {
        $ref = match ($r['objek']) {
            'ruas' => (int) $r['ruas_id'],
            'jbt' => $r['jembatan_no'],
            default => (int) $r['trotoar_tahun'].':'.(int) $r['trotoar_no'],
        };

        return [
            'id' => (int) $r['id'],
            'objek' => $r['objek'],
            'ref' => $ref,
            'objek_nama' => $r['objek_nama'],
            'kecamatan' => $r['kecamatan'],
            'riwayat_id' => $r['riwayat_id'] === null ? null : (int) $r['riwayat_id'],
            'riwayat_label' => $r['riwayat_label'],
            'kategori' => $r['kategori'],
            'judul' => $r['judul'],
            'nomor' => $r['nomor'],
            'tanggal' => $r['tanggal'],
            'keterangan' => $r['keterangan'],
            'url' => $r['url'],
            'punya_berkas' => (bool) $r['punya_berkas'],
            'file_nama' => $r['file_nama'],
            'file_tipe' => $r['file_tipe'] ?? null,
            'file_ukuran' => $r['file_ukuran'] === null ? null : (int) $r['file_ukuran'],
        ];
    }
}
