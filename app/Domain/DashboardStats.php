<?php

declare(strict_types=1);

namespace App\Domain;

use App\Support\Wilayah;

/**
 * Agregasi dan perbandingan data dashboard (murni tanpa ketergantungan DB)
 * sehingga mudah diuji terhadap hasil perhitungan manual.
 */
final class DashboardStats
{
    /**
     * Ringkasan kondisi, per kecamatan, top rusak berat, dan kelengkapan ruas jalan.
     *
     * @param  list<array>  $rows
     */
    public static function summarizeRuas(array $rows): array
    {
        $jumlah = count($rows);
        $totalKm = 0.0;
        $kondisiKm = [0.0, 0.0, 0.0, 0.0];
        $ruasPerKondisi = [0, 0, 0, 0];
        $tanpaKoordinat = 0;
        $lhrKosong = 0;

        $kecMap = [];
        foreach (Wilayah::kecamatan() as $kec) {
            $kecMap[$kec] = [
                'nama' => $kec,
                'jumlah' => 0,
                'panjang' => 0.0,
                'mantap_km' => 0.0,
                'kondisi_km' => [0.0, 0.0, 0.0, 0.0],
            ];
        }

        $damaged = [];
        foreach ($rows as $r) {
            $panjang = (float) ($r['panjang'] ?? 0.0);
            $kondisi = is_array($r['kondisi'] ?? null) ? $r['kondisi'] : [0.0, 0.0, 0.0, 0.0];
            $totalKm += $panjang;

            for ($i = 0; $i < 4; $i++) {
                $v = (float) ($kondisi[$i] ?? 0.0);
                $kondisiKm[$i] += $v;
                if ($v > 0.0) {
                    $ruasPerKondisi[$i]++;
                }
            }

            $kec = (string) ($r['kecamatan'] ?? '');
            if (! isset($kecMap[$kec]) && $kec !== '') {
                $kecMap[$kec] = [
                    'nama' => $kec,
                    'jumlah' => 0,
                    'panjang' => 0.0,
                    'mantap_km' => 0.0,
                    'kondisi_km' => [0.0, 0.0, 0.0, 0.0],
                ];
            }
            if (isset($kecMap[$kec])) {
                $kecMap[$kec]['jumlah']++;
                $kecMap[$kec]['panjang'] += $panjang;
                $kecMap[$kec]['mantap_km'] += (float) ($kondisi[0] ?? 0.0) + (float) ($kondisi[1] ?? 0.0);
                for ($i = 0; $i < 4; $i++) {
                    $kecMap[$kec]['kondisi_km'][$i] += (float) ($kondisi[$i] ?? 0.0);
                }
            }

            if (($r['lat'] ?? null) === null || ($r['lng'] ?? null) === null) {
                $tanpaKoordinat++;
            }
            if (trim((string) ($r['lhr'] ?? '')) === '') {
                $lhrKosong++;
            }

            $rb = (float) ($kondisi[3] ?? 0.0);
            if ($rb > 0.0) {
                $damaged[] = [
                    'id' => (int) $r['id'],
                    'tahun' => isset($r['tahun']) ? (int) $r['tahun'] : null,
                    'nama' => (string) $r['nama'],
                    'kecamatan' => $kec,
                    'panjang' => round($panjang, 3),
                    'perkerasan' => $r['perkerasan'] ?? [0, 0, 0, 0, 0],
                    'kondisi' => array_map(static fn ($v) => round((float) $v, 3), $kondisi),
                    'rusak_berat_km' => round($rb, 3),
                    'rusak_berat_pct' => $panjang > 0 ? round(($rb / $panjang) * 100, 1) : 0.0,
                ];
            }
        }

        usort($damaged, static fn (array $a, array $b): int => $b['rusak_berat_km'] <=> $a['rusak_berat_km']);
        $damaged = array_slice($damaged, 0, 5);

        $perKec = array_values(array_map(static function (array $item): array {
            $item['panjang'] = round($item['panjang'], 3);
            $item['mantap_km'] = round($item['mantap_km'], 3);
            $item['kondisi_km'] = array_map(static fn ($v) => round($v, 3), $item['kondisi_km']);

            return $item;
        }, $kecMap));
        usort($perKec, static fn (array $a, array $b): int => $b['panjang'] <=> $a['panjang'] ?: $b['jumlah'] <=> $a['jumlah']);

        $totalKm = round($totalKm, 3);
        $kondisiKm = array_map(static fn ($v) => round($v, 3), $kondisiKm);
        $kondisiPct = array_map(
            static fn ($v) => $totalKm > 0 ? round(($v / $totalKm) * 100, 1) : 0.0,
            $kondisiKm,
        );
        $mantapKm = round($kondisiKm[0] + $kondisiKm[1], 3);
        $mantapPct = $totalKm > 0 ? round(($mantapKm / $totalKm) * 100, 1) : 0.0;

        return [
            'has_data' => $jumlah > 0,
            'jumlah' => $jumlah,
            'total_km' => $totalKm,
            'mantap_km' => $mantapKm,
            'mantap_pct' => $mantapPct,
            'kondisi_km' => $kondisiKm,
            'kondisi_pct' => $kondisiPct,
            'ruas_per_kondisi' => $ruasPerKondisi,
            'per_kecamatan' => $perKec,
            'rusak_berat_terpanjang' => $damaged,
            'kelengkapan' => [
                'tanpa_koordinat' => $tanpaKoordinat,
                'lhr_kosong' => $lhrKosong,
            ],
        ];
    }

    /**
     * Ringkasan kondisi jembatan (berdasarkan kode komponen tertinggi 0–5),
     * per kecamatan, dan kelengkapan data.
     *
     * @param  list<array>  $rows
     */
    public static function summarizeJembatan(array $rows): array
    {
        $jumlah = count($rows);
        $counts = [0, 0, 0, 0, 0, 0];
        $tanpaKoordinat = 0;
        $tanpaRuas = 0;

        $kecMap = [];
        foreach (Wilayah::kecamatan() as $kec) {
            $kecMap[$kec] = ['nama' => $kec, 'jumlah' => 0, 'baik' => 0, 'sedang' => 0, 'rusak' => 0];
        }

        foreach ($rows as $j) {
            $kondisi = is_array($j['kondisi'] ?? null) ? $j['kondisi'] : [0, 0, 0, 0];
            $code = KondisiJembatan::nilai(array_map('intval', $kondisi));
            $code = max(0, min(5, $code));
            $counts[$code]++;

            $kec = (string) ($j['kecamatan'] ?? '');
            if (! isset($kecMap[$kec]) && $kec !== '') {
                $kecMap[$kec] = ['nama' => $kec, 'jumlah' => 0, 'baik' => 0, 'sedang' => 0, 'rusak' => 0];
            }
            if (isset($kecMap[$kec])) {
                $kecMap[$kec]['jumlah']++;
                if ($code === 0) {
                    $kecMap[$kec]['baik']++;
                } elseif ($code <= 2) {
                    $kecMap[$kec]['sedang']++;
                } else {
                    $kecMap[$kec]['rusak']++;
                }
            }

            if (($j['lat'] ?? null) === null || ($j['lng'] ?? null) === null) {
                $tanpaKoordinat++;
            }
            if (($j['ruas_id'] ?? null) === null) {
                $tanpaRuas++;
            }
        }

        $perKec = array_values($kecMap);
        usort($perKec, static fn (array $a, array $b): int => $b['jumlah'] <=> $a['jumlah']);

        $baik = $counts[0];
        $sedang = $counts[1] + $counts[2];
        $rusakRingan = $counts[3];
        $rusakBerat = $counts[4];
        $runtuh = $counts[5];
        $rusakTotal = $rusakRingan + $rusakBerat + $runtuh;

        return [
            'has_data' => $jumlah > 0,
            'jumlah' => $jumlah,
            'baik' => $baik,
            'sedang' => $sedang,
            'rusak_ringan' => $rusakRingan,
            'rusak_berat' => $rusakBerat,
            'runtuh' => $runtuh,
            'rusak_total' => $rusakTotal,
            'counts_per_kode' => $counts,
            'per_kecamatan' => $perKec,
            'kelengkapan' => [
                'tanpa_koordinat' => $tanpaKoordinat,
                'tanpa_ruas' => $tanpaRuas,
            ],
        ];
    }

    /**
     * Ringkasan trotoar tanpa nilai/pelaksana.
     * Mencakup distribusi status kondisi trotoar (0=Baik, 1=Sedang, 2=Rusak Ringan, 3=Rusak Berat)
     * yang mengikuti skala kondisi ruas jalan, serta cakupan riwayat pemeliharaan.
     *
     * @param  list<array>  $rows
     * @param  list<array>  $riwayatTrotoar
     */
    public static function summarizeTrotoar(array $rows, array $riwayatTrotoar = []): array
    {
        $jumlah = count($rows);
        $totalPanjangM = 0.0;
        $terdataPanjang = 0;
        $kondisiCounts = [0, 0, 0, 0];
        $kondisiM = [0.0, 0.0, 0.0, 0.0];

        $kecMap = [];
        foreach (Wilayah::kecamatan() as $kec) {
            $kecMap[$kec] = ['nama' => $kec, 'jumlah' => 0, 'total_panjang_m' => 0.0];
        }

        $trotoarKeys = [];
        foreach ($rows as $t) {
            $key = (int) $t['tahun'].':'.(int) $t['no'];
            $trotoarKeys[$key] = true;

            $k = max(0, min(3, (int) ($t['kondisi'] ?? 0)));
            $kondisiCounts[$k]++;

            $panjang = ($t['panjang'] ?? null) === null ? null : (float) $t['panjang'];
            if ($panjang !== null) {
                $totalPanjangM += $panjang;
                $kondisiM[$k] += $panjang;
                $terdataPanjang++;
            }

            $kec = (string) ($t['kecamatan'] ?? '');
            if (! isset($kecMap[$kec]) && $kec !== '') {
                $kecMap[$kec] = ['nama' => $kec, 'jumlah' => 0, 'total_panjang_m' => 0.0];
            }
            if (isset($kecMap[$kec])) {
                $kecMap[$kec]['jumlah']++;
                if ($panjang !== null) {
                    $kecMap[$kec]['total_panjang_m'] += $panjang;
                }
            }
        }

        $perKec = array_values(array_map(static function (array $item): array {
            $item['total_panjang_m'] = round($item['total_panjang_m'], 2);

            return $item;
        }, $kecMap));
        usort($perKec, static fn (array $a, array $b): int => $b['total_panjang_m'] <=> $a['total_panjang_m'] ?: $b['jumlah'] <=> $a['jumlah']);

        // Hitung cakupan kondisi dari riwayat penanganan trotoar (jika ada).
        $coveredKeys = [];
        $distribusiSesudah = [];
        foreach ($riwayatTrotoar as $w) {
            if (($w['kondisi_sebelum'] ?? null) === null && ($w['kondisi_sesudah'] ?? null) === null) {
                continue;
            }
            $refKey = (int) ($w['trotoar_tahun'] ?? 0).':'.(int) ($w['trotoar_no'] ?? 0);
            if ($trotoarKeys && ! isset($trotoarKeys[$refKey])) {
                continue;
            }
            $coveredKeys[$refKey] = true;
            if (($w['kondisi_sesudah'] ?? null) !== null) {
                $k = (int) $w['kondisi_sesudah'];
                $distribusiSesudah[$k] = ($distribusiSesudah[$k] ?? 0) + 1;
            }
        }

        $mantapJumlah = $kondisiCounts[0] + $kondisiCounts[1];
        $rusakTotal = $kondisiCounts[2] + $kondisiCounts[3];
        $mantapPct = $jumlah > 0 ? round(($mantapJumlah / $jumlah) * 100, 1) : 0.0;

        return [
            'has_data' => $jumlah > 0,
            'jumlah' => $jumlah,
            'total_panjang_m' => round($totalPanjangM, 2),
            'terdata_panjang' => $terdataPanjang,
            'kondisi_counts' => $kondisiCounts,
            'kondisi_m' => array_map(static fn (float $v): float => round($v, 2), $kondisiM),
            'baik' => $kondisiCounts[0],
            'sedang' => $kondisiCounts[1],
            'rusak_ringan' => $kondisiCounts[2],
            'rusak_berat' => $kondisiCounts[3],
            'rusak_total' => $rusakTotal,
            'mantap_jumlah' => $mantapJumlah,
            'mantap_pct' => $mantapPct,
            'per_kecamatan' => $perKec,
            'kondisi_dari_riwayat' => [
                'tercakup' => count($coveredKeys),
                'total_trotoar' => $jumlah,
                'distribusi_sesudah' => $distribusiSesudah,
            ],
            'catatan_keterbatasan' => 'Nomor trotoar hanya berlaku per tahun, sehingga perbandingan antartahun berupa selisih jumlah kegiatan dan total panjang terdata, bukan pelacakan per segmen trotoar yang sama.',
        ];
    }

    /** Selisih ruas tahun aktif terhadap tahun pembanding (null bila salah satu belum ada data). */
    public static function diffRuas(array $current, ?array $compare): ?array
    {
        if ($compare === null || ! $current['has_data'] || ! $compare['has_data']) {
            return null;
        }

        return [
            'jumlah' => $current['jumlah'] - $compare['jumlah'],
            'total_km' => round($current['total_km'] - $compare['total_km'], 3),
            'mantap_km' => round($current['mantap_km'] - $compare['mantap_km'], 3),
            'mantap_pct' => round($current['mantap_pct'] - $compare['mantap_pct'], 1),
        ];
    }

    /** Selisih jembatan tahun aktif terhadap tahun pembanding. */
    public static function diffJembatan(array $current, ?array $compare): ?array
    {
        if ($compare === null || ! $current['has_data'] || ! $compare['has_data']) {
            return null;
        }

        return [
            'jumlah' => $current['jumlah'] - $compare['jumlah'],
            'baik' => $current['baik'] - $compare['baik'],
            'sedang' => $current['sedang'] - $compare['sedang'],
            'rusak_total' => $current['rusak_total'] - $compare['rusak_total'],
        ];
    }

    /** Selisih trotoar tahun aktif terhadap tahun pembanding. */
    public static function diffTrotoar(array $current, ?array $compare): ?array
    {
        if ($compare === null || ! $current['has_data'] || ! $compare['has_data']) {
            return null;
        }

        return [
            'jumlah' => $current['jumlah'] - $compare['jumlah'],
            'total_panjang_m' => round($current['total_panjang_m'] - $compare['total_panjang_m'], 2),
        ];
    }

    /**
     * Agregasi tren penanganan dari tabel riwayat per tahun.
     * Hanya tren penanganan dari riwayat yang memuat total nilai.
     *
     * @param  list<array>  $rows
     * @return list<array{tahun: int, jumlah: int, panjang_km: float, total_nilai: int, ruas: int, jbt: int, trotoar: int}>
     */
    public static function summarizeRiwayatTrend(array $rows): array
    {
        $byYear = [];
        foreach ($rows as $w) {
            $y = (int) $w['tahun'];
            if (! isset($byYear[$y])) {
                $byYear[$y] = [
                    'tahun' => $y,
                    'jumlah' => 0,
                    'panjang_km' => 0.0,
                    'total_nilai' => 0,
                    'ruas' => 0,
                    'jbt' => 0,
                    'trotoar' => 0,
                ];
            }
            $byYear[$y]['jumlah']++;
            $byYear[$y]['panjang_km'] += (float) ($w['panjang'] ?? $w['panjang_km'] ?? 0.0);
            $byYear[$y]['total_nilai'] += (int) ($w['nilai'] ?? 0);
            $obj = (string) ($w['objek'] ?? '');
            if (isset($byYear[$y][$obj])) {
                $byYear[$y][$obj]++;
            }
        }

        ksort($byYear);

        return array_values(array_map(static function (array $row): array {
            $row['panjang_km'] = round($row['panjang_km'], 3);

            return $row;
        }, $byYear));
    }
}
