<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;

final class RuasRepository
{
    private const MASTER_SELECT = 'SELECT id, nama, kecamatan, akses, panjang_km AS panjang, lebar_m AS lebar,
        perkerasan_km AS perkerasan, kondisi_km AS kondisi, lhr, keterangan,
        maps_url, lat, lng FROM ruas';

    private const YEARLY_SELECT = 'SELECT rt.tahun, r.id, r.nama, r.kecamatan, r.akses,
        rt.panjang_km AS panjang, rt.lebar_m AS lebar,
        rt.perkerasan_km AS perkerasan, rt.kondisi_km AS kondisi,
        rt.lhr, rt.keterangan, r.maps_url, r.lat, r.lng
        FROM ruas_tahunan rt
        INNER JOIN ruas r ON r.id = rt.ruas_id';

    /** @param ?int $year null = daftar identitas master (untuk pilihan ruas di form lain) */
    public function all(?int $year = null): array
    {
        if ($year === null) {
            $rows = Database::pdo()->query(self::MASTER_SELECT.' ORDER BY id')->fetchAll();

            return array_map([self::class, 'hydrate'], $rows);
        }
        $st = Database::pdo()->prepare(self::YEARLY_SELECT.' WHERE rt.tahun = ? ORDER BY r.id');
        $st->execute([$year]);

        return array_map([self::class, 'hydrate'], $st->fetchAll());
    }

    public function find(int $id, ?int $year = null): ?array
    {
        if ($year === null) {
            $st = Database::pdo()->prepare(self::MASTER_SELECT.' WHERE id = ?');
            $st->execute([$id]);
        } else {
            $st = Database::pdo()->prepare(self::YEARLY_SELECT.' WHERE rt.tahun = ? AND rt.ruas_id = ?');
            $st->execute([$year, $id]);
        }
        $row = $st->fetch();

        return $row ? self::hydrate($row) : null;
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array>
     */
    public function findMany(array $ids, ?int $year = null): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if (! $ids) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        if ($year === null) {
            $st = Database::pdo()->prepare(self::MASTER_SELECT." WHERE id IN ({$placeholders})");
            $st->execute($ids);
        } else {
            $st = Database::pdo()->prepare(self::YEARLY_SELECT." WHERE rt.tahun = ? AND rt.ruas_id IN ({$placeholders})");
            $st->execute([$year, ...$ids]);
        }
        $map = [];
        foreach ($st->fetchAll() as $row) {
            $hydrated = self::hydrate($row);
            $map[$hydrated['id']] = $hydrated;
        }

        return $map;
    }

    /** Mengembalikan daftar tahun yang memiliki snapshot untuk ruas ini. */
    public function yearsForRuas(int $id): array
    {
        $st = Database::pdo()->prepare('SELECT tahun FROM ruas_tahunan WHERE ruas_id = ? ORDER BY tahun DESC');
        $st->execute([$id]);

        return array_map('intval', $st->fetchAll(\PDO::FETCH_COLUMN));
    }

    public function relationCounts(int $id): array
    {
        $pdo = Database::pdo();
        $jbt = $pdo->prepare('SELECT COUNT(*) FROM jembatan WHERE ruas_id = ?');
        $jbt->execute([$id]);
        $riw = $pdo->prepare("SELECT COUNT(*) FROM riwayat WHERE objek = 'ruas' AND ruas_id = ?");
        $riw->execute([$id]);
        $dok = $pdo->prepare("SELECT COUNT(*) FROM dokumen WHERE objek = 'ruas' AND ruas_id = ?");
        $dok->execute([$id]);

        return [
            'jembatan' => (int) $jbt->fetchColumn(),
            'riwayat' => (int) $riw->fetchColumn(),
            'dokumen' => (int) $dok->fetchColumn(),
        ];
    }

    public function remainingSnapshotCount(int $id, int $excludeYear): int
    {
        $st = Database::pdo()->prepare('SELECT COUNT(*) FROM ruas_tahunan WHERE ruas_id = ? AND tahun <> ?');
        $st->execute([$id, $excludeYear]);

        return (int) $st->fetchColumn();
    }

    public function create(int $id, array $d, int $year = 2026, bool $syncMaster = true): void
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $pdo->prepare(self::masterSql($syncMaster))->execute([':id' => $id] + self::params($d));
            $pdo->prepare(self::snapshotSql(false))->execute([':tahun' => $year, ':ruas_id' => $id] + self::snapshotParams($d));
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /** @param list<array{id: int, data: array}> $items */
    public function upsertBatch(array $items): void
    {
        $this->upsertBatchForYear(2026, $items, true);
    }

    /** @param list<array{id: int, data: array}> $items */
    public function upsertBatchForYear(int $year, array $items, bool $syncMaster = true): void
    {
        if (! $items) {
            return;
        }
        $pdo = Database::pdo();
        $master = $pdo->prepare(self::masterSql($syncMaster));
        $snapshot = $pdo->prepare(self::snapshotSql(true));

        $pdo->beginTransaction();
        try {
            foreach ($items as $item) {
                $master->execute([':id' => $item['id']] + self::params($item['data']));
                $snapshot->execute([':tahun' => $year, ':ruas_id' => $item['id']] + self::snapshotParams($item['data']));
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public function update(int $id, array $d, int $year = 2026, bool $syncMaster = true): void
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $pdo->prepare(self::snapshotSql(true))->execute([':tahun' => $year, ':ruas_id' => $id] + self::snapshotParams($d));

            if ($syncMaster) {
                $pdo->prepare(
                    'UPDATE ruas SET nama = :nama, kecamatan = :kecamatan, akses = :akses, panjang_km = :panjang,
                     lebar_m = :lebar, perkerasan_km = :perkerasan, kondisi_km = :kondisi, lhr = :lhr,
                     keterangan = :keterangan, maps_url = :maps_url, lat = :lat, lng = :lng WHERE id = :id'
                )->execute([':id' => $id] + self::params($d));
            } else {
                $pdo->prepare(
                    'UPDATE ruas SET nama = :nama, kecamatan = :kecamatan, akses = :akses,
                     maps_url = :maps_url, lat = :lat, lng = :lng WHERE id = :id'
                )->execute([
                    ':id' => $id,
                    ':nama' => $d['nama'],
                    ':kecamatan' => $d['kecamatan'],
                    ':akses' => $d['akses'],
                    ':maps_url' => $d['maps_url'],
                    ':lat' => $d['lat'],
                    ':lng' => $d['lng'],
                ]);
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public function delete(int $id, int $year = 2026): bool
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $st = $pdo->prepare('DELETE FROM ruas_tahunan WHERE tahun = ? AND ruas_id = ?');
            $st->execute([$year, $id]);
            $deleted = $st->rowCount() > 0;
            if ($deleted) {
                $remaining = $pdo->prepare('SELECT COUNT(*) FROM ruas_tahunan WHERE ruas_id = ?');
                $remaining->execute([$id]);
                if ((int) $remaining->fetchColumn() === 0) {
                    $pdo->prepare('DELETE FROM ruas WHERE id = ?')->execute([$id]);
                }
            }
            $pdo->commit();

            return $deleted;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    private static function masterSql(bool $syncSnapshotFields): string
    {
        $sql = 'INSERT INTO ruas (id, nama, kecamatan, akses, panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan, maps_url, lat, lng)
            VALUES (:id, :nama, :kecamatan, :akses, :panjang, :lebar, :perkerasan, :kondisi, :lhr, :keterangan, :maps_url, :lat, :lng)';
        if ($syncSnapshotFields) {
            $sql .= ' ON DUPLICATE KEY UPDATE nama = VALUES(nama), kecamatan = VALUES(kecamatan), akses = VALUES(akses),
                panjang_km = VALUES(panjang_km), lebar_m = VALUES(lebar_m), perkerasan_km = VALUES(perkerasan_km),
                kondisi_km = VALUES(kondisi_km), lhr = VALUES(lhr), keterangan = VALUES(keterangan),
                maps_url = VALUES(maps_url), lat = VALUES(lat), lng = VALUES(lng)';
        } else {
            $sql .= ' ON DUPLICATE KEY UPDATE nama = VALUES(nama), kecamatan = VALUES(kecamatan), akses = VALUES(akses),
                maps_url = VALUES(maps_url), lat = VALUES(lat), lng = VALUES(lng)';
        }

        return $sql;
    }

    private static function snapshotSql(bool $upsert): string
    {
        $sql = 'INSERT INTO ruas_tahunan (tahun, ruas_id, panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan)
            VALUES (:tahun, :ruas_id, :panjang, :lebar, :perkerasan, :kondisi, :lhr, :keterangan)';
        if ($upsert) {
            $sql .= ' ON DUPLICATE KEY UPDATE panjang_km = VALUES(panjang_km), lebar_m = VALUES(lebar_m),
                perkerasan_km = VALUES(perkerasan_km), kondisi_km = VALUES(kondisi_km),
                lhr = VALUES(lhr), keterangan = VALUES(keterangan)';
        }

        return $sql;
    }

    private static function params(array $d): array
    {
        return [
            ':nama' => $d['nama'], ':kecamatan' => $d['kecamatan'], ':akses' => $d['akses'],
            ':panjang' => $d['panjang'], ':lebar' => $d['lebar'],
            ':perkerasan' => json_encode($d['perkerasan']), ':kondisi' => json_encode($d['kondisi']),
            ':lhr' => $d['lhr'], ':keterangan' => $d['keterangan'], ':maps_url' => $d['maps_url'],
            ':lat' => $d['lat'], ':lng' => $d['lng'],
        ];
    }

    private static function snapshotParams(array $d): array
    {
        return [
            ':panjang' => $d['panjang'],
            ':lebar' => $d['lebar'],
            ':perkerasan' => json_encode($d['perkerasan']),
            ':kondisi' => json_encode($d['kondisi']),
            ':lhr' => $d['lhr'],
            ':keterangan' => $d['keterangan'],
        ];
    }

    private static function hydrate(array $r): array
    {
        return [
            'tahun' => isset($r['tahun']) ? (int) $r['tahun'] : null,
            'id' => (int) $r['id'], 'nama' => $r['nama'], 'kecamatan' => $r['kecamatan'], 'akses' => $r['akses'],
            'panjang' => (float) $r['panjang'], 'lebar' => (float) $r['lebar'],
            'perkerasan' => json_decode($r['perkerasan'], true), 'kondisi' => json_decode($r['kondisi'], true),
            'lhr' => $r['lhr'], 'keterangan' => $r['keterangan'] ?? '', 'maps_url' => $r['maps_url'],
            'lat' => $r['lat'] === null ? null : (float) $r['lat'],
            'lng' => $r['lng'] === null ? null : (float) $r['lng'],
        ];
    }
}
