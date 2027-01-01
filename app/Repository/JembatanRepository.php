<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use App\Domain\KondisiJembatan;

final class JembatanRepository
{
    private const SELECT = 'SELECT j.tahun, j.no, j.nama, j.ruas_id, r.nama AS ruas, j.kecamatan,
        j.panjang_m AS panjang, j.lebar_m AS lebar, j.bentang, j.tipe, j.kondisi,
        CASE WHEN j.tipe_struktur <> \'\' THEN j.tipe_struktur ELSE COALESCE(jm.tipe_struktur, \'\') END AS tipe_struktur,
        CASE WHEN j.sta <> \'\' THEN j.sta ELSE COALESCE(jm.sta, \'\') END AS sta,
        CASE WHEN j.maps_url <> \'\' THEN j.maps_url ELSE COALESCE(jm.maps_url, \'\') END AS maps_url,
        COALESCE(j.lat, jm.lat) AS lat,
        COALESCE(j.lng, jm.lng) AS lng
        FROM jembatan_tahunan j
        LEFT JOIN jembatan jm ON jm.no = j.no
        LEFT JOIN ruas r ON r.id = j.ruas_id';

    private const MASTER_SELECT = 'SELECT j.no, j.nama, j.ruas_id, r.nama AS ruas, j.kecamatan,
        j.panjang_m AS panjang, j.lebar_m AS lebar, j.bentang, j.tipe, j.kondisi,
        j.tipe_struktur, j.sta, j.maps_url, j.lat, j.lng
        FROM jembatan j LEFT JOIN ruas r ON r.id = j.ruas_id';

    public function all(int $year = 2026): array
    {
        $st = Database::pdo()->prepare(self::SELECT.' WHERE j.tahun = ? ORDER BY j.no');
        $st->execute([$year]);

        return array_map([self::class, 'hydrate'], $st->fetchAll());
    }

    public function find(string $no, ?int $year = null): ?array
    {
        $sql = $year === null ? self::MASTER_SELECT.' WHERE j.no = ?' : self::SELECT.' WHERE j.tahun = ? AND j.no = ?';
        $args = $year === null ? [$no] : [$year, $no];
        $st = Database::pdo()->prepare($sql);
        $st->execute($args);
        $row = $st->fetch();

        return $row ? self::hydrate($row) : null;
    }

    public function existsMaster(string $no): bool
    {
        $st = Database::pdo()->prepare('SELECT 1 FROM jembatan WHERE no = ?');
        $st->execute([$no]);

        return (bool) $st->fetchColumn();
    }

    public function yearsForJembatan(string $no): array
    {
        $st = Database::pdo()->prepare('SELECT tahun FROM jembatan_tahunan WHERE no = ? ORDER BY tahun DESC');
        $st->execute([$no]);

        return array_map('intval', $st->fetchAll(\PDO::FETCH_COLUMN));
    }

    public function relationCounts(string $no): array
    {
        $pdo = Database::pdo();
        $riw = $pdo->prepare("SELECT COUNT(*) FROM riwayat WHERE objek = 'jbt' AND jembatan_no = ?");
        $riw->execute([$no]);
        $dok = $pdo->prepare("SELECT COUNT(*) FROM dokumen WHERE objek = 'jbt' AND jembatan_no = ?");
        $dok->execute([$no]);

        return [
            'riwayat' => (int) $riw->fetchColumn(),
            'dokumen' => (int) $dok->fetchColumn(),
        ];
    }

    public function remainingSnapshotCount(string $no, int $excludeYear): int
    {
        $st = Database::pdo()->prepare('SELECT COUNT(*) FROM jembatan_tahunan WHERE no = ? AND tahun <> ?');
        $st->execute([$no, $excludeYear]);

        return (int) $st->fetchColumn();
    }

    /**
     * @param  list<string>  $nos
     * @return array<string, array>
     */
    public function findMany(array $nos, int $year = 2026): array
    {
        $nos = array_values(array_unique($nos));
        if (! $nos) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($nos), '?'));
        $st = Database::pdo()->prepare(self::SELECT." WHERE j.tahun = ? AND j.no IN ({$placeholders})");
        $st->execute([$year, ...$nos]);
        $map = [];
        foreach ($st->fetchAll() as $row) {
            $hydrated = self::hydrate($row);
            $map[$hydrated['no']] = $hydrated;
        }

        return $map;
    }

    /**
     * @param  list<string>  $nos
     * @return array<string, array>
     */
    public function findManyMaster(array $nos): array
    {
        $nos = array_values(array_unique(array_filter($nos, static fn (string $n): bool => $n !== '')));
        if (! $nos) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($nos), '?'));
        $st = Database::pdo()->prepare(self::MASTER_SELECT." WHERE j.no IN ({$placeholders})");
        $st->execute($nos);
        $map = [];
        foreach ($st->fetchAll() as $row) {
            $hydrated = self::hydrate($row);
            $map[$hydrated['no']] = $hydrated;
        }

        return $map;
    }

    public function create(string $no, array $d, int $year = 2026, bool $syncMaster = true): void
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $pdo->prepare(self::identitySql($syncMaster))->execute([':no' => $no] + self::params($d));
            $pdo->prepare(self::snapshotSql(false))->execute([':tahun' => $year, ':no' => $no] + self::params($d));
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /** @param list<array{no: string, data: array}> $items */
    public function upsertBatch(array $items): void
    {
        $this->upsertBatchForYear(2026, $items, true);
    }

    /** @param list<array{no: string, data: array}> $items */
    public function upsertBatchForYear(int $year, array $items, bool $syncMaster = true): void
    {
        if (! $items) {
            return;
        }
        $pdo = Database::pdo();
        $identity = $pdo->prepare(self::identitySql($syncMaster));
        $snapshot = $pdo->prepare(self::snapshotSql(true));
        $pdo->beginTransaction();
        try {
            foreach ($items as $item) {
                $params = [':no' => $item['no']] + self::params($item['data']);
                $identity->execute($params);
                $snapshot->execute([':tahun' => $year] + $params);
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public function update(string $no, array $d, int $year = 2026, bool $syncMaster = true): void
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $params = [':tahun' => $year, ':no' => $no] + self::params($d);
            $pdo->prepare(
                'UPDATE jembatan_tahunan SET nama = :nama, ruas_id = :ruas_id, kecamatan = :kecamatan,
                 panjang_m = :panjang, lebar_m = :lebar, bentang = :bentang, tipe = :tipe, kondisi = :kondisi,
                 tipe_struktur = :tipe_struktur, sta = :sta, maps_url = :maps_url, lat = :lat, lng = :lng
                 WHERE tahun = :tahun AND no = :no'
            )->execute($params);

            if ($syncMaster) {
                $pdo->prepare(
                    'UPDATE jembatan SET nama = :nama, ruas_id = :ruas_id, kecamatan = :kecamatan, panjang_m = :panjang,
                     lebar_m = :lebar, bentang = :bentang, tipe = :tipe, kondisi = :kondisi, tipe_struktur = :tipe_struktur,
                     sta = :sta, maps_url = :maps_url, lat = :lat, lng = :lng WHERE no = :no'
                )->execute([':no' => $no] + self::params($d));
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public function delete(string $no, int $year = 2026): bool
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $st = $pdo->prepare('DELETE FROM jembatan_tahunan WHERE tahun = ? AND no = ?');
            $st->execute([$year, $no]);
            $deleted = $st->rowCount() > 0;
            if ($deleted) {
                $remaining = $pdo->prepare('SELECT COUNT(*) FROM jembatan_tahunan WHERE no = ?');
                $remaining->execute([$no]);
                if ((int) $remaining->fetchColumn() === 0) {
                    $pdo->prepare('DELETE FROM jembatan WHERE no = ?')->execute([$no]);
                }
            }
            $pdo->commit();

            return $deleted;
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    private static function identitySql(bool $update): string
    {
        $sql = 'INSERT INTO jembatan
            (no, nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng)
            VALUES (:no, :nama, :ruas_id, :kecamatan, :panjang, :lebar, :bentang, :tipe, :kondisi, :tipe_struktur, :sta, :maps_url, :lat, :lng)';
        if ($update) {
            $sql .= ' ON DUPLICATE KEY UPDATE nama = VALUES(nama), ruas_id = VALUES(ruas_id), kecamatan = VALUES(kecamatan),
                panjang_m = VALUES(panjang_m), lebar_m = VALUES(lebar_m), bentang = VALUES(bentang),
                tipe = VALUES(tipe), kondisi = VALUES(kondisi),
                tipe_struktur = VALUES(tipe_struktur), sta = VALUES(sta),
                maps_url = VALUES(maps_url), lat = VALUES(lat), lng = VALUES(lng)';
        } else {
            // Saat mengimpor tahun lebih lama, tetap lengkapi koordinat/atribut lokasi master yang masih kosong.
            $sql .= ' ON DUPLICATE KEY UPDATE
                tipe_struktur = IF(tipe_struktur = \'\', VALUES(tipe_struktur), tipe_struktur),
                sta = IF(sta = \'\', VALUES(sta), sta),
                maps_url = IF(maps_url = \'\', VALUES(maps_url), maps_url),
                lat = COALESCE(lat, VALUES(lat)),
                lng = COALESCE(lng, VALUES(lng))';
        }

        return $sql;
    }

    private static function snapshotSql(bool $upsert): string
    {
        $sql = 'INSERT INTO jembatan_tahunan
            (tahun, no, nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng)
            VALUES (:tahun, :no, :nama, :ruas_id, :kecamatan, :panjang, :lebar, :bentang, :tipe, :kondisi, :tipe_struktur, :sta, :maps_url, :lat, :lng)';
        if ($upsert) {
            $sql .= ' ON DUPLICATE KEY UPDATE nama = VALUES(nama), ruas_id = VALUES(ruas_id), kecamatan = VALUES(kecamatan),
                panjang_m = VALUES(panjang_m), lebar_m = VALUES(lebar_m), bentang = VALUES(bentang),
                tipe = VALUES(tipe), kondisi = VALUES(kondisi),
                tipe_struktur = VALUES(tipe_struktur), sta = VALUES(sta),
                maps_url = VALUES(maps_url), lat = VALUES(lat), lng = VALUES(lng)';
        }

        return $sql;
    }

    private static function params(array $d): array
    {
        return [
            ':nama' => $d['nama'], ':ruas_id' => $d['ruas_id'], ':kecamatan' => $d['kecamatan'],
            ':panjang' => $d['panjang'], ':lebar' => $d['lebar'], ':bentang' => $d['bentang'],
            ':tipe' => json_encode($d['tipe'], JSON_UNESCAPED_UNICODE), ':kondisi' => json_encode($d['kondisi']),
            ':tipe_struktur' => $d['tipe_struktur'], ':sta' => $d['sta'], ':maps_url' => $d['maps_url'],
            ':lat' => $d['lat'], ':lng' => $d['lng'],
        ];
    }

    private static function hydrate(array $r): array
    {
        $kondisi = json_decode($r['kondisi'], true);

        return [
            'tahun' => isset($r['tahun']) ? (int) $r['tahun'] : null,
            'no' => $r['no'], 'nama' => $r['nama'],
            'ruas_id' => $r['ruas_id'] === null ? null : (int) $r['ruas_id'], 'ruas' => $r['ruas'] ?? '',
            'kecamatan' => $r['kecamatan'],
            'panjang' => (float) $r['panjang'], 'lebar' => (float) $r['lebar'], 'bentang' => (int) $r['bentang'],
            'tipe' => json_decode($r['tipe'], true), 'kondisi' => $kondisi,
            'nilai_kondisi' => KondisiJembatan::nilai($kondisi),
            'status' => KondisiJembatan::status($kondisi),
            'tipe_struktur' => $r['tipe_struktur'], 'sta' => $r['sta'], 'maps_url' => $r['maps_url'],
            'lat' => $r['lat'] === null ? null : (float) $r['lat'],
            'lng' => $r['lng'] === null ? null : (float) $r['lng'],
        ];
    }
}
