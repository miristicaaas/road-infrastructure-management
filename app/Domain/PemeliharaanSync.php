<?php

declare(strict_types=1);

namespace App\Domain;

/**
 * Logika sinkronisasi otomatis dari catatan Pemeliharaan ke data aset
 * (Ruas Jalan, Jembatan, dan Trotoar). Murni tanpa ketergantungan DB
 * agar mudah diuji unit.
 */
final class PemeliharaanSync
{
    public const RUAS_KONDISI_LABEL = ['Baik', 'Sedang', 'Rusak Ringan', 'Rusak Berat'];

    /**
     * Memperbarui distribusi kondisi ruas [baik, sedang, rusak_ringan, rusak_berat]
     * sebesar $panjangDitangani km menuju $kondisiSesudah, dengan mengambil terlebih dahulu
     * dari $kondisiSebelum lalu dari kondisi terburuk lainnya agar total panjang tetap utuh.
     *
     * @param  list<float|int>  $kondisi
     * @return array{changed: bool, kondisi: list<float>, moved_km: float, summary: string}
     */
    public static function applyRuasCondition(
        array $kondisi,
        float $panjangRuas,
        float $panjangDitangani,
        ?int $kondisiSebelum,
        ?int $kondisiSesudah,
    ): array {
        $out = self::normalisasiRuas($kondisi);
        if ($kondisiSesudah === null || $kondisiSesudah < 0 || $kondisiSesudah > 3 || $panjangDitangani <= 0.0 || $panjangRuas <= 0.0) {
            return ['changed' => false, 'kondisi' => $out, 'moved_km' => 0.0, 'summary' => ''];
        }

        $target = $kondisiSesudah;
        $remaining = round(min($panjangDitangani, $panjangRuas), 3);

        // Urutan sumber pengurangan: kondisi_sebelum lebih dulu, lalu dari kondisi terburuk (3 -> 0) selain target.
        $sources = [];
        if ($kondisiSebelum !== null && $kondisiSebelum >= 0 && $kondisiSebelum <= 3 && $kondisiSebelum !== $target) {
            $sources[] = $kondisiSebelum;
        }
        for ($i = 3; $i >= 0; $i--) {
            if ($i !== $target && ! in_array($i, $sources, true)) {
                $sources[] = $i;
            }
        }

        $beforeTarget = $out[$target];
        $moved = 0.0;
        foreach ($sources as $src) {
            if ($remaining <= 0.0004) {
                break;
            }
            $take = min($out[$src], $remaining);
            if ($take > 0.0) {
                $out[$src] = round($out[$src] - $take, 3);
                $moved = round($moved + $take, 3);
                $remaining = round($remaining - $take, 3);
            }
        }

        if ($moved <= 0.0004) {
            return ['changed' => false, 'kondisi' => $out, 'moved_km' => 0.0, 'summary' => ''];
        }

        $out[$target] = round($out[$target] + $moved, 3);
        $out = self::reconcileRuasSum($out, $panjangRuas, $target);

        $label = self::RUAS_KONDISI_LABEL[$target];
        $summary = sprintf(
            'Kondisi Ruas diperbarui otomatis: %s %s → %s km (+%s km).',
            $label,
            number_format($beforeTarget, 3, ',', '.'),
            number_format($out[$target], 3, ',', '.'),
            number_format($moved, 3, ',', '.'),
        );

        return ['changed' => true, 'kondisi' => $out, 'moved_km' => $moved, 'summary' => $summary];
    }

    /**
     * Mengembalikan perubahan yang tercatat pada kegiatan (kondisi $sebelum → $sesudah).
     * Bila kondisi ruas masih persis seperti sesudah kegiatan, hasilnya persis seperti sebelum kegiatan.
     * Bila sudah bergeser karena kegiatan lain, hanya km yang dipindahkan kegiatan ini yang dikembalikan.
     *
     * @param  list<float|int>  $kondisi  kondisi ruas saat ini
     * @param  list<float|int>  $sebelum
     * @param  list<float|int>  $sesudah
     * @return array{changed: bool, kondisi: list<float>, summary: string}
     */
    public static function revertRuasCondition(array $kondisi, float $panjangRuas, array $sebelum, array $sesudah): array
    {
        $out = self::normalisasiRuas($kondisi);
        $sebelum = self::normalisasiRuas($sebelum);
        $sesudah = self::normalisasiRuas($sesudah);

        $moved = 0.0;
        $target = 0;
        for ($i = 1; $i < 4; $i++) {
            if ($sesudah[$i] - $sebelum[$i] > $sesudah[$target] - $sebelum[$target]) {
                $target = $i;
            }
        }
        $next = $out;
        // Dari kondisi terburuk, supaya kerusakan tidak hilang bila sisa km tidak mencukupi.
        for ($i = 3; $i >= 0; $i--) {
            $take = round(min($sebelum[$i] - $sesudah[$i], $next[$target]), 3);
            if ($i === $target || $take <= 0.0004) {
                continue;
            }
            $next[$target] = round($next[$target] - $take, 3);
            $next[$i] = round($next[$i] + $take, 3);
            $moved = round($moved + $take, 3);
        }
        if ($moved <= 0.0004) {
            return ['changed' => false, 'kondisi' => $out, 'summary' => ''];
        }
        $next = $out === $sesudah ? $sebelum : self::reconcileRuasSum($next, $panjangRuas, $target);

        return [
            'changed' => true,
            'kondisi' => $next,
            'summary' => sprintf('Kondisi Ruas dikembalikan (%s km).', number_format($moved, 3, ',', '.')),
        ];
    }

    /**
     * Memperbarui kode kondisi 4 komponen jembatan [atas, bawah, fondasi, lantai] (0–5):
     * - Jika $komponenTarget ditentukan (mis. [0, 3]), perbarui komponen tersebut ke $kondisiSesudah.
     * - Jika kosong, perbaiki seluruh komponen yang nilainya lebih buruk daripada $kondisiSesudah.
     *
     * @param  list<int>  $kondisi
     * @param  ?list<int>  $komponenTarget
     * @return array{changed: bool, kondisi: list<int>, before_nilai: int, after_nilai: int, summary: string}
     */
    public static function applyJembatanCondition(
        array $kondisi,
        ?int $kondisiSebelum,
        ?int $kondisiSesudah,
        ?array $komponenTarget = null,
    ): array {
        $out = array_map(static fn ($v): int => max(0, min(5, (int) $v)), array_slice(array_values($kondisi), 0, 4));
        while (count($out) < 4) {
            $out[] = 0;
        }
        $beforeNilai = KondisiJembatan::nilai($out);
        if ($kondisiSesudah === null || $kondisiSesudah < 0 || $kondisiSesudah > 5) {
            return ['changed' => false, 'kondisi' => $out, 'before_nilai' => $beforeNilai, 'after_nilai' => $beforeNilai, 'summary' => ''];
        }

        $next = $out;
        $targets = is_array($komponenTarget)
            ? array_values(array_unique(array_filter(array_map('intval', $komponenTarget), static fn (int $i): bool => $i >= 0 && $i <= 3)))
            : [];

        if ($targets) {
            foreach ($targets as $idx) {
                $next[$idx] = $kondisiSesudah;
            }
        } else {
            $improvedAny = false;
            for ($i = 0; $i < 4; $i++) {
                if ($next[$i] > $kondisiSesudah) {
                    $next[$i] = $kondisiSesudah;
                    $improvedAny = true;
                }
            }
            // Jika pengguna secara eksplisit mencatat penurunan kondisi (sesudah > sebelum) dan semua komponen masih lebih baik.
            if (! $improvedAny && $kondisiSebelum !== null && $kondisiSesudah > $kondisiSebelum) {
                for ($i = 0; $i < 4; $i++) {
                    if ($next[$i] === $beforeNilai) {
                        $next[$i] = $kondisiSesudah;
                    }
                }
            }
        }

        $changed = $next !== $out;
        $afterNilai = KondisiJembatan::nilai($next);
        $summary = $changed
            ? sprintf(
                'Kondisi Jembatan diperbarui otomatis: %s (%d) → %s (%d).',
                KondisiJembatan::status($out),
                $beforeNilai,
                KondisiJembatan::status($next),
                $afterNilai,
            )
            : '';

        return [
            'changed' => $changed,
            'kondisi' => $next,
            'before_nilai' => $beforeNilai,
            'after_nilai' => $afterNilai,
            'summary' => $summary,
        ];
    }

    /**
     * Mengembalikan komponen jembatan yang diubah kegiatan. Komponen yang tidak diubah kegiatan,
     * atau yang nilainya sudah diperbarui lagi setelahnya, dibiarkan.
     *
     * @param  list<int>  $kondisi  kondisi jembatan saat ini
     * @param  list<int>  $sebelum
     * @param  list<int>  $sesudah
     * @return array{changed: bool, kondisi: list<int>, summary: string}
     */
    public static function revertJembatanCondition(array $kondisi, array $sebelum, array $sesudah): array
    {
        $out = array_map(static fn (int $i): int => max(0, min(5, (int) ($kondisi[$i] ?? 0))), range(0, 3));
        $next = $out;
        for ($i = 0; $i < 4; $i++) {
            if (isset($sebelum[$i], $sesudah[$i]) && $sebelum[$i] !== $sesudah[$i] && $next[$i] === $sesudah[$i]) {
                $next[$i] = $sebelum[$i];
            }
        }
        $changed = $next !== $out;
        $summary = $changed
            ? sprintf('Kondisi Jembatan dikembalikan ke %s (%d).', KondisiJembatan::status($next), KondisiJembatan::nilai($next))
            : '';

        return ['changed' => $changed, 'kondisi' => $next, 'summary' => $summary];
    }

    /**
     * Memperbarui status kondisi dan metadata pemeliharaan pada data trotoar
     * (kondisi 0–3 seperti jalan, serta kegiatan, nilai, pelaksana bila terisi).
     *
     * @return array{changed: bool, data: array, summary: string}
     */
    public static function applyTrotoarUpdate(array $trotoar, array $pemeliharaan): array
    {
        $next = $trotoar;
        $changes = [];

        $kondisiSesudah = $pemeliharaan['kondisi_sesudah'] ?? null;
        if ($kondisiSesudah !== null && (int) $kondisiSesudah >= 0 && (int) $kondisiSesudah <= 3) {
            $oldK = max(0, min(3, (int) ($trotoar['kondisi'] ?? 0)));
            $newK = (int) $kondisiSesudah;
            if ($newK !== $oldK) {
                $next['kondisi'] = $newK;
                $changes[] = sprintf(
                    'kondisi %s → %s',
                    self::RUAS_KONDISI_LABEL[$oldK],
                    self::RUAS_KONDISI_LABEL[$newK],
                );
            }
        }
        $jenis = trim((string) ($pemeliharaan['jenis'] ?? ''));
        if ($jenis !== '' && $jenis !== (string) ($trotoar['kegiatan'] ?? '')) {
            $next['kegiatan'] = mb_substr($jenis, 0, 200, 'UTF-8');
            $changes[] = 'kegiatan';
        }
        $nilai = (int) ($pemeliharaan['nilai'] ?? 0);
        if ($nilai > 0 && $nilai !== (int) ($trotoar['nilai'] ?? 0)) {
            $next['nilai'] = $nilai;
            $changes[] = 'nilai';
        }
        $kontraktor = trim((string) ($pemeliharaan['kontraktor'] ?? ''));
        if ($kontraktor !== '' && $kontraktor !== (string) ($trotoar['pelaksana'] ?? '')) {
            $next['pelaksana'] = mb_substr($kontraktor, 0, 150, 'UTF-8');
            $changes[] = 'pelaksana';
        }

        $changed = $changes !== [];
        $summary = $changed
            ? 'Data Trotoar diperbarui otomatis ('.implode(', ', $changes).').'
            : '';

        return ['changed' => $changed, 'data' => $next, 'summary' => $summary];
    }

    /**
     * Mengembalikan status kondisi trotoar yang diubah kegiatan.
     * Kegiatan, nilai, dan pelaksana sengaja tidak dikembalikan.
     *
     * @return array{changed: bool, data: array, summary: string}
     */
    public static function revertTrotoarCondition(array $trotoar, int $sebelum, int $sesudah): array
    {
        $current = max(0, min(3, (int) ($trotoar['kondisi'] ?? 0)));
        if ($sebelum === $sesudah || $current !== $sesudah) {
            return ['changed' => false, 'data' => $trotoar, 'summary' => ''];
        }

        return [
            'changed' => true,
            'data' => array_merge($trotoar, ['kondisi' => $sebelum]),
            'summary' => sprintf(
                'Kondisi Trotoar dikembalikan dari %s ke %s.',
                self::RUAS_KONDISI_LABEL[$sesudah],
                self::RUAS_KONDISI_LABEL[$sebelum],
            ),
        ];
    }

    /**
     * Memeriksa apakah field yang memengaruhi sinkronisasi aset berubah antara catatan lama dan baru.
     * Mencegah pergeseran ganda saat impor ulang berkas yang sama atau saat hanya mengubah uraian/lokasi.
     */
    public static function hasSyncChanges(array $before, array $after): bool
    {
        if (
            (string) ($before['objek'] ?? '') !== (string) ($after['objek'] ?? '')
            || (string) ($before['ref'] ?? '') !== (string) ($after['ref'] ?? '')
            || (int) ($before['tahun'] ?? 0) !== (int) ($after['tahun'] ?? 0)
            || ($before['kondisi_sebelum'] ?? null) !== ($after['kondisi_sebelum'] ?? null)
            || ($before['kondisi_sesudah'] ?? null) !== ($after['kondisi_sesudah'] ?? null)
        ) {
            return true;
        }
        if (($after['objek'] ?? '') === 'ruas') {
            return abs((float) ($before['panjang'] ?? 0) - (float) ($after['panjang'] ?? 0)) > 0.0005;
        }
        if (($after['objek'] ?? '') === 'trotoar') {
            return trim((string) ($before['jenis'] ?? '')) !== trim((string) ($after['jenis'] ?? ''))
                || (int) ($before['nilai'] ?? 0) !== (int) ($after['nilai'] ?? 0)
                || trim((string) ($before['kontraktor'] ?? '')) !== trim((string) ($after['kontraktor'] ?? ''));
        }

        return false;
    }

    /** @param list<float|int> $kondisi @return list<float> */
    private static function normalisasiRuas(array $kondisi): array
    {
        $out = array_map(static fn ($v): float => round(max(0.0, (float) $v), 3), array_slice(array_values($kondisi), 0, 4));

        return array_pad($out, 4, 0.0);
    }

    /** @param list<float> $values @return list<float> */
    private static function reconcileRuasSum(array $values, float $panjangRuas, int $preferIndex): array
    {
        $diff = round($panjangRuas - array_sum($values), 3);
        if (abs($diff) > 0.0 && abs($diff) <= 0.005 && $values[$preferIndex] + $diff >= 0.0) {
            $values[$preferIndex] = round($values[$preferIndex] + $diff, 3);
        }

        return $values;
    }
}
