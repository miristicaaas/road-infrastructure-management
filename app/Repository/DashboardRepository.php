<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use PDO;

final class DashboardRepository
{
    /** Mengambil baris ruas tahunan untuk satu tahun atau daftar tahun. */
    public function ruasByYears(array $years): array
    {
        $years = array_values(array_unique(array_map('intval', $years)));
        if (! $years) {
            return [];
        }
        $in = implode(',', array_fill(0, count($years), '?'));
        $st = Database::pdo()->prepare(
            "SELECT rt.tahun, r.id, r.nama, r.kecamatan,
                    rt.panjang_km AS panjang, rt.perkerasan_km AS perkerasan,
                    rt.kondisi_km AS kondisi, rt.lhr, r.lat, r.lng
             FROM ruas_tahunan rt
             INNER JOIN ruas r ON r.id = rt.ruas_id
             WHERE rt.tahun IN ({$in})
             ORDER BY rt.tahun DESC, r.id ASC"
        );
        $st->execute($years);

        return array_map(static function (array $r): array {
            return [
                'tahun' => (int) $r['tahun'],
                'id' => (int) $r['id'],
                'nama' => $r['nama'],
                'kecamatan' => $r['kecamatan'],
                'panjang' => (float) $r['panjang'],
                'perkerasan' => json_decode((string) $r['perkerasan'], true) ?: [0, 0, 0, 0, 0],
                'kondisi' => json_decode((string) $r['kondisi'], true) ?: [0, 0, 0, 0],
                'lhr' => (string) $r['lhr'],
                'lat' => $r['lat'] === null ? null : (float) $r['lat'],
                'lng' => $r['lng'] === null ? null : (float) $r['lng'],
            ];
        }, $st->fetchAll());
    }

    /** Mengambil baris jembatan tahunan untuk daftar tahun. */
    public function jembatanByYears(array $years): array
    {
        $years = array_values(array_unique(array_map('intval', $years)));
        if (! $years) {
            return [];
        }
        $in = implode(',', array_fill(0, count($years), '?'));
        $st = Database::pdo()->prepare(
            "SELECT tahun, no, nama, ruas_id, kecamatan, kondisi, lat, lng
             FROM jembatan_tahunan
             WHERE tahun IN ({$in})
             ORDER BY tahun DESC, no ASC"
        );
        $st->execute($years);

        return array_map(static function (array $r): array {
            return [
                'tahun' => (int) $r['tahun'],
                'no' => $r['no'],
                'nama' => $r['nama'],
                'ruas_id' => $r['ruas_id'] === null ? null : (int) $r['ruas_id'],
                'kecamatan' => $r['kecamatan'],
                'kondisi' => json_decode((string) $r['kondisi'], true) ?: [0, 0, 0, 0],
                'lat' => $r['lat'] === null ? null : (float) $r['lat'],
                'lng' => $r['lng'] === null ? null : (float) $r['lng'],
            ];
        }, $st->fetchAll());
    }

    /** Mengambil data trotoar (tanpa nilai dan pelaksana) untuk daftar tahun atau semua tahun. */
    public function trotoarByYears(?array $years = null): array
    {
        if ($years === null) {
            $rows = Database::pdo()->query(
                'SELECT tahun, no, kecamatan, panjang_m AS panjang, kondisi FROM trotoar ORDER BY tahun ASC, no ASC'
            )->fetchAll();
        } else {
            $years = array_values(array_unique(array_map('intval', $years)));
            if (! $years) {
                return [];
            }
            $in = implode(',', array_fill(0, count($years), '?'));
            $st = Database::pdo()->prepare(
                "SELECT tahun, no, kecamatan, panjang_m AS panjang, kondisi
                 FROM trotoar WHERE tahun IN ({$in}) ORDER BY tahun ASC, no ASC"
            );
            $st->execute($years);
            $rows = $st->fetchAll();
        }

        return array_map(static fn (array $r): array => [
            'tahun' => (int) $r['tahun'],
            'no' => (int) $r['no'],
            'kecamatan' => $r['kecamatan'],
            'panjang' => $r['panjang'] === null ? null : (float) $r['panjang'],
            'kondisi' => max(0, min(3, (int) ($r['kondisi'] ?? 0))),
        ], $rows);
    }

    /** Riwayat penanganan trotoar yang memiliki data kondisi sebelum/sesudah. */
    public function riwayatTrotoarDenganKondisi(?array $years = null): array
    {
        if ($years === null) {
            $rows = Database::pdo()->query(
                "SELECT trotoar_tahun, trotoar_no, kondisi_sebelum, kondisi_sesudah
                 FROM riwayat
                 WHERE objek = 'trotoar' AND (kondisi_sebelum IS NOT NULL OR kondisi_sesudah IS NOT NULL)"
            )->fetchAll();
        } else {
            $years = array_values(array_unique(array_map('intval', $years)));
            if (! $years) {
                return [];
            }
            $in = implode(',', array_fill(0, count($years), '?'));
            $st = Database::pdo()->prepare(
                "SELECT trotoar_tahun, trotoar_no, kondisi_sebelum, kondisi_sesudah
                 FROM riwayat
                 WHERE objek = 'trotoar' AND trotoar_tahun IN ({$in})
                   AND (kondisi_sebelum IS NOT NULL OR kondisi_sesudah IS NOT NULL)"
            );
            $st->execute($years);
            $rows = $st->fetchAll();
        }

        return array_map(static fn (array $r): array => [
            'trotoar_tahun' => (int) $r['trotoar_tahun'],
            'trotoar_no' => (int) $r['trotoar_no'],
            'kondisi_sebelum' => $r['kondisi_sebelum'] === null ? null : (int) $r['kondisi_sebelum'],
            'kondisi_sesudah' => $r['kondisi_sesudah'] === null ? null : (int) $r['kondisi_sesudah'],
        ], $rows);
    }

    /** Agregasi tren penanganan dari tabel riwayat langsung di SQL. */
    public function riwayatTrendSql(?int $fromYear = null, ?int $toYear = null): array
    {
        $where = [];
        $params = [];
        if ($fromYear !== null) {
            $where[] = 'tahun >= ?';
            $params[] = [$fromYear, PDO::PARAM_INT];
        }
        if ($toYear !== null) {
            $where[] = 'tahun <= ?';
            $params[] = [$toYear, PDO::PARAM_INT];
        }

        $sql = "SELECT tahun,
                       COUNT(*) AS jumlah,
                       COALESCE(SUM(panjang_km), 0) AS panjang_km,
                       COALESCE(SUM(nilai), 0) AS total_nilai,
                       SUM(CASE WHEN objek = 'ruas' THEN 1 ELSE 0 END) AS ruas,
                       SUM(CASE WHEN objek = 'jbt' THEN 1 ELSE 0 END) AS jbt,
                       SUM(CASE WHEN objek = 'trotoar' THEN 1 ELSE 0 END) AS trotoar
                FROM riwayat"
            .($where ? ' WHERE '.implode(' AND ', $where) : '')
            .' GROUP BY tahun ORDER BY tahun ASC';

        $st = Database::pdo()->prepare($sql);
        foreach ($params as $i => [$val, $type]) {
            $st->bindValue($i + 1, $val, $type);
        }
        $st->execute();

        return array_map(static fn (array $r): array => [
            'tahun' => (int) $r['tahun'],
            'jumlah' => (int) $r['jumlah'],
            'panjang_km' => round((float) $r['panjang_km'], 3),
            'total_nilai' => (int) $r['total_nilai'],
            'ruas' => (int) $r['ruas'],
            'jbt' => (int) $r['jbt'],
            'trotoar' => (int) $r['trotoar'],
        ], $st->fetchAll());
    }
}
