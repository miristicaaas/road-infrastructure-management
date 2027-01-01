<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Auth;
use App\Database;
use App\Repository\TahunRepository;

final class SearchController extends Controller
{
    public function __construct(private TahunRepository $tahun = new TahunRepository) {}

    /** GET /api/cari?q=...&tahun=... */
    public function index(): array
    {
        Auth::require();
        $query = request()->query();
        $q = trim((string) ($query['q'] ?? ''));
        if (mb_strlen($q) < 2) {
            return ['data' => ['ruas' => [], 'jembatan' => [], 'trotoar' => []], 'q' => $q];
        }

        $years = $this->tahun->listYears();
        $year = isset($query['tahun']) && ctype_digit((string) $query['tahun'])
            ? (int) $query['tahun']
            : ($years[0] ?? (int) date('Y'));

        $like = '%'.$q.'%';
        $pdo = Database::pdo();

        if (ctype_digit($q)) {
            $rSt = $pdo->prepare(
                'SELECT r.id, r.nama, r.kecamatan, rt.tahun, rt.panjang_km AS panjang
                 FROM ruas r
                 LEFT JOIN ruas_tahunan rt ON rt.ruas_id = r.id AND rt.tahun = ?
                 WHERE r.id = ? OR r.nama LIKE ? OR r.kecamatan LIKE ?
                 ORDER BY r.id
                 LIMIT 15'
            );
            $rSt->execute([$year, (int) $q, $like, $like]);
        } else {
            $rSt = $pdo->prepare(
                'SELECT r.id, r.nama, r.kecamatan, rt.tahun, rt.panjang_km AS panjang
                 FROM ruas r
                 LEFT JOIN ruas_tahunan rt ON rt.ruas_id = r.id AND rt.tahun = ?
                 WHERE r.nama LIKE ? OR r.kecamatan LIKE ?
                 ORDER BY r.id
                 LIMIT 15'
            );
            $rSt->execute([$year, $like, $like]);
        }

        $jSt = $pdo->prepare(
            'SELECT j.no, j.nama, j.kecamatan, jt.tahun, jt.panjang_m AS panjang
             FROM jembatan j
             LEFT JOIN jembatan_tahunan jt ON jt.no = j.no AND jt.tahun = ?
             WHERE j.nama LIKE ? OR j.no LIKE ? OR j.kecamatan LIKE ?
             ORDER BY j.no
             LIMIT 15'
        );
        $jSt->execute([$year, $like, $like, $like]);

        $tSt = $pdo->prepare(
            'SELECT tahun, no, jalan, kecamatan, kegiatan, panjang_m AS panjang
             FROM trotoar
             WHERE jalan LIKE ? OR kegiatan LIKE ? OR kecamatan LIKE ?
             ORDER BY tahun DESC, no ASC
             LIMIT 15'
        );
        $tSt->execute([$like, $like, $like]);

        return [
            'q' => $q,
            'tahun' => $year,
            'data' => [
                'ruas' => array_map(static fn (array $r): array => [
                    'id' => (int) $r['id'],
                    'nama' => $r['nama'],
                    'kecamatan' => $r['kecamatan'],
                    'tahun' => $r['tahun'] !== null ? (int) $r['tahun'] : $year,
                    'panjang' => $r['panjang'] !== null ? (float) $r['panjang'] : null,
                ], $rSt->fetchAll()),
                'jembatan' => array_map(static fn (array $j): array => [
                    'no' => $j['no'],
                    'nama' => $j['nama'],
                    'kecamatan' => $j['kecamatan'],
                    'tahun' => $j['tahun'] !== null ? (int) $j['tahun'] : $year,
                    'panjang' => $j['panjang'] !== null ? (float) $j['panjang'] : null,
                ], $jSt->fetchAll()),
                'trotoar' => array_map(static fn (array $t): array => [
                    'tahun' => (int) $t['tahun'],
                    'no' => (int) $t['no'],
                    'jalan' => $t['jalan'],
                    'kecamatan' => $t['kecamatan'],
                    'kegiatan' => $t['kegiatan'],
                    'panjang' => $t['panjang'] !== null ? (float) $t['panjang'] : null,
                ], $tSt->fetchAll()),
            ],
        ];
    }
}
