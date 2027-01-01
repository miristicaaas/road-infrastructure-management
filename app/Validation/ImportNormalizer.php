<?php

declare(strict_types=1);

namespace App\Validation;

use App\HttpException;
use App\Support\Wilayah;

/**
 * Normalisasi nilai khusus untuk alur impor Excel di DataTransferController.
 *
 * Validator form manual (RuasValidator, JembatanValidator, TrotoarValidator)
 * tetap ketat dan tidak dilonggarkan; normalisasi toleran hanya berlaku di sini.
 */
final class ImportNormalizer
{
    public const IMPORT_TOLERANSI_KM = 0.01;

    private const MANUAL_TOLERANSI_KM = 0.002;

    private const INT_ROUND_EPSILON = 0.01;

    private const KOMPONEN_JEMBATAN = [
        0 => ['field' => 'kondisi_atas', 'label' => 'Bangunan atas'],
        1 => ['field' => 'kondisi_bawah', 'label' => 'Bangunan bawah'],
        2 => ['field' => 'kondisi_fondasi', 'label' => 'Fondasi'],
        3 => ['field' => 'kondisi_lantai', 'label' => 'Lantai'],
    ];

    /**
     * Mengurai angka desimal dengan toleransi format Indonesia (spasi, "Rp",
     * titik ribuan, koma desimal). Untuk bidang desimal, satu titik seperti
     * "1.234" dibaca sebagai 1,234 (desimal).
     *
     * @param  ?string  $warning  diisi bila teks dikonversi dari format non-standar
     */
    public static function parseDecimal(mixed $raw, ?string &$warning = null): ?float
    {
        $warning = null;
        $parsed = self::parseNumericCore($raw, false);
        if ($parsed === null) {
            return null;
        }
        $warning = $parsed['warning'];

        return $parsed['value'];
    }

    /**
     * Mengurai bilangan bulat dengan toleransi format Indonesia (spasi, "Rp",
     * titik ribuan seperti "1.234" -> 1234, serta pembulatan hasil rumus
     * dengan selisih pecahan sangat kecil <= 0,01).
     *
     * @param  ?string  $warning  diisi bila nilai dikonversi atau dibulatkan
     */
    public static function parseInteger(mixed $raw, ?string &$warning = null): ?int
    {
        $warning = null;
        $parsed = self::parseNumericCore($raw, true);
        if ($parsed === null) {
            return null;
        }
        $val = $parsed['value'];
        if ($val < PHP_INT_MIN || $val > PHP_INT_MAX) {
            return null;
        }

        $rounded = round($val);
        $fracDiff = abs($val - $rounded);
        if ($fracDiff > self::INT_ROUND_EPSILON) {
            return null;
        }

        $notes = [];
        if ($parsed['warning'] !== null) {
            $notes[] = $parsed['warning'];
        }
        if ($fracDiff > 0.0) {
            $notes[] = sprintf('Nilai pecahan (%s) dibulatkan menjadi %d.', self::rawLabel($raw), (int) $rounded);
        }
        $warning = $notes ? implode(' ', $notes) : null;

        return (int) $rounded;
    }

    /**
     * Mencocokkan kecamatan terhadap daftar Wilayah::kecamatan() secara toleran:
     * - abaikan huruf besar/kecil dan spasi berlebih
     * - abaikan awalan "Kec." atau "Kecamatan"
     * - terima akhiran saja (mis. "Kota", "Selatan") selama cocok dengan satu nama
     */
    public static function normalizeKecamatan(mixed $raw, ?string &$warning = null): string
    {
        $warning = null;
        $original = trim((string) ($raw ?? ''));
        if ($original === '') {
            return '';
        }

        if (in_array($original, Wilayah::kecamatan(), true)) {
            return $original;
        }

        $collapsed = preg_replace('/\s+/u', ' ', $original) ?? $original;
        $stripped = preg_replace('/^(?:kecamatan|kec)\.?\s+/iu', '', $collapsed) ?? $collapsed;
        $stripped = preg_replace(['/\btim\.?$/iu', '/\bsel\.?$/iu', '/\but\.?$/iu', '/\bbar\.?$/iu', '/\btengg\.?$/iu'], ['timur', 'selatan', 'utara', 'barat', 'tenggara'], $stripped) ?? $stripped;
        $lower = mb_strtolower(trim($stripped), 'UTF-8');

        // 1. Kecocokan penuh tanpa beda huruf (setelah menghapus awalan Kec./Kecamatan).
        foreach (Wilayah::kecamatan() as $canonical) {
            if (mb_strtolower($canonical, 'UTF-8') === $lower) {
                $warning = "Kecamatan \"{$original}\" dinormalisasi menjadi \"{$canonical}\".";

                return $canonical;
            }
        }

        // 2. Kecocokan akhiran saja (mis. "Kota", "Selatan") bila unik.
        $suffixMatches = [];
        foreach (Wilayah::kecamatan() as $canonical) {
            $canonicalLower = mb_strtolower($canonical, 'UTF-8');
            if (str_ends_with($canonicalLower, ' '.$lower)) {
                $suffixMatches[] = $canonical;
            }
        }

        if (count($suffixMatches) === 1) {
            $canonical = $suffixMatches[0];
            $warning = "Kecamatan \"{$original}\" dibaca sebagai \"{$canonical}\".";

            return $canonical;
        }

        // 3. Salah ketik ringan pada nama lengkap (mis. "Pontinak Kota") bila hanya satu kecamatan yang mendekati.
        $nearMatches = array_values(array_filter(
            Wilayah::kecamatan(),
            // Nama pendek diberi toleransi lebih kecil agar tidak tertukar dengan kecamatan lain.
            static fn (string $canonical): bool => levenshtein(mb_strtolower($canonical, 'UTF-8'), $lower) <= min(2, intdiv(mb_strlen($canonical, 'UTF-8'), 4)),
        ));
        if (count($nearMatches) === 1) {
            $warning = "Kecamatan \"{$original}\" dibaca sebagai \"{$nearMatches[0]}\".";

            return $nearMatches[0];
        }

        // Tidak cocok / ambigu -> kembalikan apa adanya agar ditolak oleh validator.
        return $original;
    }

    /**
     * Menormalkan baris impor Ruas, menerapkan toleransi jumlah perkerasan & kondisi
     * 0,01 km (dengan peringatan) dan pesan galat konkret bila melampaui 0,01 km,
     * lalu memvalidasi melalui RuasValidator.
     *
     * @return array{data: array, warnings: list<array{field: string, message: string}>}
     */
    public static function validateRuas(array $item): array
    {
        $warnings = [];
        $errors = [];
        $norm = $item;

        $addWarning = static function (string $field, ?string $msg) use (&$warnings): void {
            if ($msg !== null) {
                $warnings[] = ['field' => $field, 'message' => $msg];
            }
        };

        // Kode akses kosong dianggap "N".
        $rawAkses = trim((string) ($item['akses'] ?? ''));
        if ($rawAkses === '') {
            if (array_key_exists('akses', $item)) {
                $addWarning('akses', 'Kode akses kosong diisi nilai bawaan "N".');
            }
            $norm['akses'] = 'N';
        } else {
            $norm['akses'] = match (mb_strtolower($rawAkses, 'UTF-8')) {
                '-', 'nasional', 'jalan nasional' => 'N',
                'provinsi', 'propinsi', 'jalan provinsi' => 'P',
                'kota', 'kabupaten', 'kabupaten/kota', 'jalan kota' => 'K',
                default => strtoupper($rawAkses),
            };
            if ($norm['akses'] !== strtoupper($rawAkses)) {
                $addWarning('akses', "Kode akses \"{$rawAkses}\" dibaca sebagai \"{$norm['akses']}\".");
            }
        }

        // Kecamatan toleran.
        $norm['kecamatan'] = self::normalizeKecamatan($item['kecamatan'] ?? '', $w);
        $addWarning('kecamatan', $w);

        // Panjang & lebar (desimal).
        $panjang = self::parseDecimal($item['panjang'] ?? null, $w);
        $addWarning('panjang', $w);
        if ($panjang !== null) {
            $norm['panjang'] = $panjang;
        }

        $lebar = self::parseDecimal($item['lebar'] ?? null, $w);
        $addWarning('lebar', $w);
        if ($lebar !== null) {
            $norm['lebar'] = $lebar;
        }

        // Koordinat opsional (desimal).
        foreach (['lat', 'lng'] as $coordField) {
            if (array_key_exists($coordField, $item) && trim((string) ($item[$coordField] ?? '')) !== '') {
                $parsed = self::parseDecimal($item[$coordField], $w);
                $addWarning($coordField, $w);
                if ($parsed !== null) {
                    $norm[$coordField] = $parsed;
                }
            }
        }

        // Perkerasan (5 angka) & kondisi (4 angka).
        $norm['perkerasan'] = self::normalizeFloatArray($item['perkerasan'] ?? null, 5, 'perkerasan', $warnings);
        $norm['kondisi'] = self::normalizeFloatArray($item['kondisi'] ?? null, 4, 'kondisi', $warnings);

        // Cek jumlah perkerasan dan kondisi dengan toleransi impor 0,01 km.
        if ($panjang !== null && $panjang > 0) {
            foreach (['perkerasan' => 'perkerasan', 'kondisi' => 'kondisi'] as $field => $label) {
                $arr = $norm[$field];
                if (! self::isAllNonNegativeFloats($arr)) {
                    continue;
                }
                $sum = array_sum($arr);
                $diff = $panjang - $sum;
                $absDiff = abs($diff);

                if ($absDiff > self::IMPORT_TOLERANSI_KM) {
                    $errors[$field] = sprintf(
                        'Jumlah %s %s km tidak sama dengan panjang ruas %s km (selisih %s km, batas toleransi 0,01 km).',
                        $label,
                        self::fmtKm($sum),
                        self::fmtKm($panjang),
                        self::fmtKm($absDiff),
                    );
                } elseif ($absDiff > self::MANUAL_TOLERANSI_KM) {
                    $norm[$field] = self::adjustSumWithinTolerance($arr, $panjang);
                    $addWarning(
                        $field,
                        sprintf(
                            'Selisih jumlah %s (%s km terhadap panjang %s km) dalam toleransi impor 0,01 km dan dibulatkan otomatis.',
                            $label,
                            self::fmtKm($sum),
                            self::fmtKm($panjang),
                        ),
                    );
                }
            }
        }

        try {
            $data = RuasValidator::validate($norm);
        } catch (HttpException $e) {
            $mergedErrors = array_merge($e->details, $errors);
            throw new HttpException(422, 'Data tidak valid.', $mergedErrors);
        }

        if ($errors) {
            throw new HttpException(422, 'Data tidak valid.', $errors);
        }

        return ['data' => $data, 'warnings' => $warnings];
    }

    /**
     * Menormalkan baris impor Jembatan, menghasilkan pesan galat kondisi per komponen
     * beserta isinya, lalu memvalidasi melalui JembatanValidator.
     *
     * @return array{data: array, warnings: list<array{field: string, message: string}>}
     */
    public static function validateJembatan(array $item): array
    {
        $warnings = [];
        $errors = [];
        $norm = $item;

        $addWarning = static function (string $field, ?string $msg) use (&$warnings): void {
            if ($msg !== null) {
                $warnings[] = ['field' => $field, 'message' => $msg];
            }
        };

        $norm['kecamatan'] = self::normalizeKecamatan($item['kecamatan'] ?? '', $w);
        $addWarning('kecamatan', $w);

        foreach (['panjang', 'lebar'] as $decField) {
            $parsed = self::parseDecimal($item[$decField] ?? null, $w);
            $addWarning($decField, $w);
            if ($parsed !== null) {
                $norm[$decField] = $parsed;
            }
        }

        foreach (['lat', 'lng'] as $coordField) {
            if (array_key_exists($coordField, $item) && trim((string) ($item[$coordField] ?? '')) !== '') {
                $parsed = self::parseDecimal($item[$coordField], $w);
                $addWarning($coordField, $w);
                if ($parsed !== null) {
                    $norm[$coordField] = $parsed;
                }
            }
        }

        $bentang = self::parseInteger($item['bentang'] ?? null, $w);
        $addWarning('bentang', $w);
        if ($bentang !== null) {
            $norm['bentang'] = $bentang;
        }

        if (isset($item['ruas_id']) && trim((string) $item['ruas_id']) !== '') {
            $rawRuasId = trim((string) $item['ruas_id']);
            if (in_array(strtoupper($rawRuasId), ['JPO', '-', 'NONE', 'TIDAK ADA'], true)) {
                $norm['ruas_id'] = null;
                $addWarning('ruas_id', "ID Ruas bernilai \"{$rawRuasId}\" dinormalisasi menjadi kosong.");
            } else {
                $ruasId = self::parseInteger($item['ruas_id'], $w);
                $addWarning('ruas_id', $w);
                if ($ruasId !== null) {
                    $norm['ruas_id'] = $ruasId;
                }
            }
        }

        // Validasi & normalisasi kondisi per komponen (menerima angka 0-5 maupun teks Baik/Sedang/Rusak Ringan/Rusak Berat/Runtuh).
        $rawKondisi = is_array($item['kondisi'] ?? null) ? array_values($item['kondisi']) : [];
        $parsedKondisi = [];
        foreach (self::KOMPONEN_JEMBATAN as $idx => $meta) {
            $rawVal = $rawKondisi[$idx] ?? null;
            if ($rawVal === null || (is_string($rawVal) && trim($rawVal) === '')) {
                $errors[$meta['field']] = "Kondisi {$meta['label']} wajib diisi (kode 0-5 atau teks Baik/Sedang/Rusak Ringan/Rusak Berat/Runtuh).";

                continue;
            }
            $code = self::parseJembatanKondisi($rawVal, $w);
            if ($code === null || $code < 0 || $code > 5) {
                $shown = self::rawLabel($rawVal);
                $errors[$meta['field']] = "Kondisi {$meta['label']} tidak valid (isi: \"{$shown}\"). Gunakan kode 0-5 atau teks Baik, Sedang, Rusak Ringan, Rusak Berat, atau Runtuh.";

                continue;
            }
            $addWarning($meta['field'], $w);
            $parsedKondisi[$idx] = $code;
        }

        // Bila kondisi sudah punya galat spesifik per komponen, tetap jalankan JembatanValidator
        // untuk mengumpulkan galat field lain, lalu ganti pesan generik 'kondisi' dengan pesan spesifik.
        $norm['kondisi'] = count($parsedKondisi) === 4 ? $parsedKondisi : [0, 0, 0, 0];

        try {
            $data = JembatanValidator::validate($norm);
        } catch (HttpException $e) {
            $details = $e->details;
            if ($errors) {
                unset($details['kondisi']);
                $details = array_merge($details, $errors);
            }
            throw new HttpException(422, 'Data tidak valid.', $details);
        }

        if ($errors) {
            throw new HttpException(422, 'Data tidak valid.', $errors);
        }

        return ['data' => $data, 'warnings' => $warnings];
    }

    /**
     * Menormalkan baris impor Trotoar (tahun, nomor, nilai bergaya Indonesia/Rp,
     * panjang desimal Indonesia, kecamatan toleran) lalu memvalidasi via TrotoarValidator.
     *
     * @return array{data: array, warnings: list<array{field: string, message: string}>}
     */
    public static function validateTrotoar(array $item): array
    {
        $warnings = [];
        $norm = $item;

        $addWarning = static function (string $field, ?string $msg) use (&$warnings): void {
            if ($msg !== null) {
                $warnings[] = ['field' => $field, 'message' => $msg];
            }
        };

        foreach (['tahun', 'no'] as $intField) {
            $parsed = self::parseInteger($item[$intField] ?? null, $w);
            $addWarning($intField, $w);
            if ($parsed !== null) {
                $norm[$intField] = $parsed;
            }
        }

        if (($item['nilai'] ?? '') !== '' && ($item['nilai'] ?? null) !== null) {
            $nilai = self::parseInteger($item['nilai'], $w);
            $addWarning('nilai', $w);
            if ($nilai !== null) {
                $norm['nilai'] = $nilai;
            }
        }

        if (($item['panjang'] ?? '') !== '' && ($item['panjang'] ?? null) !== null) {
            $rawPjg = trim((string) $item['panjang']);
            if (in_array($rawPjg, ['-', '—', '–'], true)) {
                $norm['panjang'] = null;
            } else {
                $panjang = self::parseDecimal($item['panjang'], $w);
                $addWarning('panjang', $w);
                if ($panjang !== null) {
                    $norm['panjang'] = $panjang;
                }
            }
        }

        $norm['kecamatan'] = self::normalizeKecamatan($item['kecamatan'] ?? '', $w);
        $addWarning('kecamatan', $w);

        // Bila kolom Jalan atau Kecamatan tidak tersedia/kosong (mis. format Rekap Kegiatan dinas),
        // ekstrak otomatis dari teks Nama Kegiatan.
        $rawKegiatan = trim((string) ($item['kegiatan'] ?? ''));
        $rawJalan = trim((string) ($item['jalan'] ?? ''));
        if ($rawKegiatan !== '' && ($rawJalan === '' || $norm['kecamatan'] === '')) {
            $extracted = self::extractTrotoarFromKegiatan($rawKegiatan);
            if ($rawJalan === '' && $extracted['jalan'] !== '') {
                $norm['jalan'] = $extracted['jalan'];
                $addWarning('jalan', "Nama jalan diekstrak otomatis dari kegiatan menjadi \"{$extracted['jalan']}\".");
            }
            if ($norm['kecamatan'] === '' && $extracted['kecamatan'] !== '') {
                $norm['kecamatan'] = $extracted['kecamatan'];
                $addWarning('kecamatan', "Kecamatan diekstrak otomatis dari kegiatan menjadi \"{$extracted['kecamatan']}\".");
            }
        }

        if (array_key_exists('kondisi', $item) && $item['kondisi'] !== null && trim((string) $item['kondisi']) !== '') {
            $rawKondisi = trim((string) $item['kondisi']);
            $kNorm = strtolower(preg_replace('/[\s_-]+/', ' ', $rawKondisi) ?? $rawKondisi);
            $kondisiMap = [
                '0' => 0, 'b' => 0, 'baik' => 0, '0 baik' => 0, '0 - baik' => 0,
                '1' => 1, 's' => 1, 'sedang' => 1, '1 sedang' => 1, '1 - sedang' => 1,
                '2' => 2, 'rr' => 2, 'rusak ringan' => 2, '2 rusak ringan' => 2, '2 - rusak ringan' => 2,
                '3' => 3, 'rb' => 3, 'rusak berat' => 3, '3 rusak berat' => 3, '3 - rusak berat' => 3,
            ];
            if (array_key_exists($kNorm, $kondisiMap)) {
                $norm['kondisi'] = $kondisiMap[$kNorm];
                // Label baku hasil ekspor ("Baik", "Rusak Ringan", ...) tidak perlu peringatan agar ekspor-impor ulang bersih.
                $isCanonicalLabel = in_array(mb_strtolower($rawKondisi), ['baik', 'sedang', 'rusak ringan', 'rusak berat'], true);
                if (! ctype_digit($rawKondisi) && ! $isCanonicalLabel) {
                    $addWarning('kondisi', "Kondisi \"{$rawKondisi}\" dibaca sebagai kode {$kondisiMap[$kNorm]}.");
                }
            } else {
                $parsedK = self::parseInteger($rawKondisi, $kw);
                $addWarning('kondisi', $kw);
                if ($parsedK !== null) {
                    $norm['kondisi'] = $parsedK;
                }
            }
        }

        $data = TrotoarValidator::validate($norm);

        return ['data' => $data, 'warnings' => $warnings];
    }

    /**
     * Menormalkan baris impor Riwayat Penanganan:
     * - objek menerima variasi huruf dan sinonim ("jbt"/"jembatan", "jalan"/"ruas")
     * - referensi trotoar menerima pemisah ":", "-", atau "/"
     * - tahun, panjang, nilai, kondisi memakai aturan pengurai angka 13.2
     *
     * @return array{data: array, warnings: list<array{field: string, message: string}>}
     */
    public static function validateRiwayat(array $item): array
    {
        $warnings = [];
        $norm = $item;
        $addWarning = static function (string $field, ?string $msg) use (&$warnings): void {
            if ($msg !== null) {
                $warnings[] = ['field' => $field, 'message' => $msg];
            }
        };

        $norm['objek'] = self::normalizeRiwayatObjek($item['objek'] ?? '', $w);
        $addWarning('objek', $w);

        $rawRef = trim((string) ($item['ref'] ?? ''));
        if ($norm['objek'] === 'trotoar' && $rawRef !== '') {
            $norm['ref'] = self::normalizeTrotoarRef($rawRef, $w);
            $addWarning('ref', $w);
        } else {
            $norm['ref'] = $rawRef;
        }

        $tahun = self::parseInteger($item['tahun'] ?? null, $w);
        $addWarning('tahun', $w);
        if ($tahun !== null) {
            $norm['tahun'] = $tahun;
        }

        $rawJenis = preg_replace('/\s+/u', ' ', trim((string) ($item['jenis'] ?? ''))) ?? '';
        if ($rawJenis !== '') {
            $knownJenis = [
                'Pemeliharaan Rutin',
                'Pemeliharaan Berkala',
                'Rehabilitasi',
                'Rekonstruksi',
                'Peningkatan',
                'Pembangunan',
                'Pembangunan Trotoar',
                'Pemeliharaan Trotoar',
            ];
            foreach ($knownJenis as $canonical) {
                if (mb_strtolower($canonical, 'UTF-8') === mb_strtolower($rawJenis, 'UTF-8')) {
                    if ($canonical !== $rawJenis) {
                        $addWarning('jenis', "Jenis penanganan \"{$rawJenis}\" dinormalisasi menjadi \"{$canonical}\".");
                    }
                    $rawJenis = $canonical;
                    break;
                }
            }
            $norm['jenis'] = $rawJenis;
        }

        if ($norm['objek'] === 'ruas') {
            $panjang = self::parseDecimal($item['panjang'] ?? null, $w);
            $addWarning('panjang', $w);
            if ($panjang !== null) {
                $norm['panjang'] = $panjang;
            }
        } else {
            $norm['panjang'] = 0.0;
        }

        $rawNilai = $item['nilai'] ?? '';
        if ($rawNilai === '' || $rawNilai === null) {
            $norm['nilai'] = 0;
        } else {
            $nilai = self::parseInteger($rawNilai, $w);
            $addWarning('nilai', $w);
            if ($nilai !== null) {
                $norm['nilai'] = $nilai;
            }
        }

        foreach (['kondisi_sebelum', 'kondisi_sesudah'] as $kField) {
            $rawK = trim((string) ($item[$kField] ?? ''));
            if ($rawK === '' || $rawK === '-') {
                $norm[$kField] = null;
            } else {
                $parsedK = self::parseInteger($rawK, $w);
                $addWarning($kField, $w);
                $norm[$kField] = $parsedK ?? $rawK;
            }
        }

        $data = RiwayatValidator::validate($norm);

        return ['data' => $data, 'warnings' => $warnings];
    }

    public static function normalizeRiwayatObjek(mixed $raw, ?string &$warning = null): string
    {
        $warning = null;
        $orig = trim((string) ($raw ?? ''));
        if ($orig === '') {
            return '';
        }
        $lower = mb_strtolower($orig, 'UTF-8');
        $canonical = match ($lower) {
            'ruas', 'jalan', 'ruas jalan', 'jln' => 'ruas',
            'jbt', 'jembatan' => 'jbt',
            'trotoar' => 'trotoar',
            default => $orig,
        };
        if ($canonical !== $orig && in_array($canonical, ['ruas', 'jbt', 'trotoar'], true)) {
            $warning = "Objek \"{$orig}\" dibaca sebagai \"{$canonical}\".";
        }

        return $canonical;
    }

    public static function normalizeTrotoarRef(string $raw, ?string &$warning = null): string
    {
        $warning = null;
        $trimmed = trim($raw);
        if (preg_match('/^(\d+)\s*([:\-\/])\s*(\d+)$/', $trimmed, $m)) {
            $normalized = $m[1].':'.$m[3];
            if ($m[2] !== ':' || $normalized !== $trimmed) {
                $warning = "Referensi trotoar \"{$trimmed}\" dinormalisasi menjadi \"{$normalized}\".";
            }

            return $normalized;
        }

        return $trimmed;
    }

    /**
     * Membakukan penulisan kode jembatan ke <kode wilayah>.NNN.SSS, mis. "99.99.11.1", "99-99-011-001",
     * "9999011001", atau "99.99.jpo.001". Kode yang tidak dikenali dikembalikan apa adanya.
     */
    public static function normalizeKodeJembatan(mixed $raw, ?string &$warning = null): string
    {
        $warning = null;
        $original = trim(is_scalar($raw) ? (string) $raw : '');
        [$prov, $kab] = explode('.', Wilayah::kode());
        $isSeparated = preg_match('/^'.$prov.'[.\-\/\s]+'.$kab.'[.\-\/\s]+(\d{1,3}|JPO)[.\-\/\s]+(\d{1,3})$/i', $original, $m);
        if (! $isSeparated && ! preg_match('/^'.$prov.$kab.'(\d{3}|JPO)(\d{3})$/i', $original, $m)) {
            return $original;
        }
        $segment = ctype_digit($m[1]) ? str_pad($m[1], 3, '0', STR_PAD_LEFT) : strtoupper($m[1]);
        $kode = Wilayah::kode().".{$segment}.".str_pad($m[2], 3, '0', STR_PAD_LEFT);
        if ($kode !== $original) {
            $warning = "No. jembatan \"{$original}\" dibaca sebagai \"{$kode}\".";
        }

        return $kode;
    }

    /**
     * Mengurai kondisi komponen jembatan dari angka 0-5 maupun label teks dinas
     * (Baik -> 0, Sedang -> 1, Rusak Ringan -> 3, Rusak Berat / RusakBerat -> 4, Runtuh/Putus -> 5).
     */
    public static function parseJembatanKondisi(mixed $raw, ?string &$warning = null): ?int
    {
        $warning = null;
        if (is_int($raw)) {
            return ($raw >= 0 && $raw <= 5) ? $raw : null;
        }
        $num = self::parseInteger($raw, $numWarn);
        if ($num !== null) {
            $warning = $numWarn;

            return ($num >= 0 && $num <= 5) ? $num : null;
        }
        if (! is_string($raw)) {
            return null;
        }
        $trimmed = trim(str_replace("\u{00A0}", ' ', $raw));
        if ($trimmed === '') {
            return null;
        }
        $compact = strtolower(preg_replace('/[^a-z0-9]/i', '', $trimmed) ?? '');
        $map = [
            '0' => 0, 'b' => 0, 'baik' => 0, '0baik' => 0, 'kondisibaik' => 0,
            '1' => 1, 's' => 1, 'sedang' => 1, '1sedang' => 1, 'kondisisedang' => 1,
            '2' => 2, '2sedang' => 2,
            '3' => 3, 'rr' => 3, 'rusakringan' => 3, '3rusakringan' => 3,
            '4' => 4, 'rb' => 4, 'rusakberat' => 4, 'rusakberatruntuh' => 4, '4rusakberat' => 4, '4rusakberatruntuh' => 4,
            '5' => 5, 'runtuh' => 5, 'putus' => 5, 'rusakputus' => 5, 'kritis' => 5, '5runtuh' => 5,
        ];
        if (! array_key_exists($compact, $map)) {
            return null;
        }
        $code = $map[$compact];
        // Label baku formulir DD-2 (juga hasil ekspor) tidak perlu peringatan.
        if (in_array(mb_strtolower($trimmed, 'UTF-8'), ['baik', 'sedang', 'rusak ringan', 'rusak berat', 'runtuh'], true)) {
            return $code;
        }
        $warning = "Kondisi \"{$trimmed}\" dibaca sebagai kode {$code}.";

        return $code;
    }

    /**
     * Mengekstrak nama jalan dan kecamatan dari uraian Nama Kegiatan trotoar dinas,
     * mis. "Pembangunan Trotoar Jl. Letjend MT. Haryono - Anggrek Kec. Contoh Selatan (Lanjutan)"
     * atau "Pembangunan Trotoar Jl. Melati Raya II (APBD-P) Lanjutan Kec. Contoh Tenggara".
     *
     * @return array{jalan: string, kecamatan: string}
     */
    public static function extractTrotoarFromKegiatan(string $kegiatan): array
    {
        $clean = preg_replace('/\s+/u', ' ', trim($kegiatan)) ?? '';
        if ($clean === '') {
            return ['jalan' => '', 'kecamatan' => ''];
        }

        $kecamatan = '';
        $withoutKec = $clean;

        // 1. Cari nama kecamatan terdaftar; nama terpanjang didahulukan. Nama satu kata wajib diawali
        //    "Kec."/"Kecamatan" karena sering sama dengan nama jalan.
        $awalan = '\b(?:kecamatan|kec\.?)\s+';
        $daftar = Wilayah::kecamatan();
        usort($daftar, static fn (string $a, string $b): int => mb_strlen($b, 'UTF-8') <=> mb_strlen($a, 'UTF-8'));
        foreach ($daftar as $nama) {
            $pola = preg_replace('/\s+/u', '\s+', preg_quote($nama, '/')) ?? preg_quote($nama, '/');
            $depan = preg_match('/\s/u', $nama) === 1 ? "(?:{$awalan}|\\b)" : $awalan;
            $lengkap = '/'.$depan.$pola.'(?![\p{L}\d])/iu';
            if (preg_match($lengkap, $clean) === 1) {
                $kecamatan = $nama;
                $withoutKec = preg_replace($lengkap, '', $clean, 1) ?? $clean;
                break;
            }
        }
        // Bentuk singkat, mis. "Kec. Selatan", bila hanya cocok dengan satu kecamatan.
        if ($kecamatan === '' && preg_match('/'.$awalan.'([\p{L}\d]+)/iu', $clean, $m) === 1) {
            $cocok = self::normalizeKecamatan($m[1]);
            if (in_array($cocok, $daftar, true)) {
                $kecamatan = $cocok;
                $withoutKec = preg_replace('/'.$awalan.'[\p{L}\d]+/iu', '', $clean, 1) ?? $clean;
            }
        }

        // 2. Bersihkan keterangan tahap/anggaran dalam kurung atau kata penutup ("Lanjutan", "(APBD-P)", dll.)
        $streetSource = preg_replace('/\s*\((?:lanjutan|apbd(?:-p)?|dak|dau|tahap\s*[a-z0-9]+|perubahan)\)\s*/iu', ' ', $withoutKec) ?? $withoutKec;
        $streetSource = preg_replace('/\b(?:lanjutan|tahap\s*(?:i{1,3}|iv|v|\d+))\b/iu', ' ', $streetSource) ?? $streetSource;
        $streetSource = preg_replace('/\s+/u', ' ', trim($streetSource, " \t\n\r\0\x0B,-/")) ?? '';

        // 3. Ambil frasa jalan mulai dari "Jl." / "Jln." / "Jalan", atau hapus awalan jenis kegiatan.
        $jalan = '';
        if (preg_match('/\b((?:jl\.?|jln\.?|jalan)\s+.+)$/iu', $streetSource, $jm)) {
            $jalan = trim($jm[1], " \t\n\r\0\x0B,-/");
        } else {
            $stripped = preg_replace(
                '/^(?:pembangunan|pemeliharaan|peningkatan|rehabilitasi|rekonstruksi|penataan|perbaikan)\s+(?:trotoar|pedestrian|jalur\s+pejalan\s+kaki)?\s*/iu',
                '',
                $streetSource,
            ) ?? $streetSource;
            $jalan = trim($stripped, " \t\n\r\0\x0B,-/");
        }

        return ['jalan' => $jalan, 'kecamatan' => $kecamatan];
    }

    /**
     * @return ?array{value: float, warning: ?string}
     */
    private static function parseNumericCore(mixed $raw, bool $isIntegerField): ?array
    {
        if (is_int($raw)) {
            return ['value' => (float) $raw, 'warning' => null];
        }
        if (is_float($raw)) {
            return is_finite($raw) ? ['value' => $raw, 'warning' => null] : null;
        }
        if (! is_string($raw)) {
            return null;
        }

        $original = trim(str_replace("\u{00A0}", ' ', $raw));
        if ($original === '') {
            return null;
        }

        $s = $original;
        $converted = false;

        // Tangani tanda +/- sebelum atau sesudah "Rp".
        $sign = '';
        if (preg_match('/^([+-])\s*(.*)$/', $s, $m)) {
            $sign = $m[1];
            $s = trim($m[2]);
        }

        if (preg_match('/^(?:rp\.?|idr)\s*(.*)$/i', $s, $m)) {
            $s = trim($m[1]);
            $converted = true;
            if ($sign === '' && preg_match('/^([+-])\s*(.*)$/', $s, $sm)) {
                $sign = $sm[1];
                $s = trim($sm[2]);
            }
        }

        // Hapus satuan umum di belakang angka (mis. "1,25 km", "14 m", "2 bh").
        if (preg_match('/^(.+?)\s*(?:km|meter|m|bh|unit)\.?$/i', $s, $um) && preg_match('/\d/', $um[1])) {
            $s = trim($um[1]);
            $converted = true;
        }

        // Hapus spasi pemisah di dalam angka (mis. "1 500 000").
        if (str_contains($s, ' ')) {
            $s = str_replace(' ', '', $s);
            $converted = true;
        }

        if ($s === '') {
            return null;
        }

        // Notasi ilmiah murni tanpa koma (mis. "1.2e3").
        if (preg_match('/^\d+(?:\.\d+)?[eE][+-]?\d+$/', $s)) {
            $num = (float) ($sign.$s);

            return is_finite($num) ? ['value' => $num, 'warning' => null] : null;
        }

        // Hanya boleh berisi digit, titik, dan koma.
        if (! preg_match('/^\d[\d.,]*\d$|^\d$/', $s) || preg_match('/[.,]{2}/', $s)) {
            return null;
        }

        $hasDot = str_contains($s, '.');
        $hasComma = str_contains($s, ',');

        if ($hasDot && $hasComma) {
            $lastDot = strrpos($s, '.');
            $lastComma = strrpos($s, ',');
            if ($lastComma > $lastDot) {
                // Format Indonesia: titik ribuan, koma desimal (mis. "1.234,5").
                if (substr_count($s, ',') !== 1) {
                    return null;
                }
                [$intPart, $fracPart] = explode(',', $s, 2);
                if (! preg_match('/^\d{1,3}(?:\.\d{3})+$/', $intPart) || ! ctype_digit($fracPart)) {
                    return null;
                }
                $s = str_replace('.', '', $intPart).'.'.$fracPart;
                $converted = true;
            } else {
                // Format Inggris: koma ribuan, titik desimal (mis. "1,234.5").
                if (substr_count($s, '.') !== 1) {
                    return null;
                }
                [$intPart, $fracPart] = explode('.', $s, 2);
                if (! preg_match('/^\d{1,3}(?:,\d{3})+$/', $intPart) || ! ctype_digit($fracPart)) {
                    return null;
                }
                $s = str_replace(',', '', $intPart).'.'.$fracPart;
                $converted = true;
            }
        } elseif ($hasComma) {
            if (substr_count($s, ',') > 1) {
                if (! preg_match('/^\d{1,3}(?:,\d{3})+$/', $s)) {
                    return null;
                }
                $s = str_replace(',', '', $s);
                $converted = true;
            } else {
                // Satu koma -> pemisah desimal bergaya Indonesia (mis. "12,5").
                $s = str_replace(',', '.', $s);
                $converted = true;
            }
        } elseif ($hasDot) {
            if (substr_count($s, '.') > 1) {
                // Banyak titik -> pemisah ribuan Indonesia (mis. "1.500.000").
                if (! preg_match('/^\d{1,3}(?:\.\d{3})+$/', $s)) {
                    return null;
                }
                $s = str_replace('.', '', $s);
                $converted = true;
            } elseif ($isIntegerField && preg_match('/^\d{1,3}\.\d{3}$/', $s)) {
                // Bidang bilangan bulat: "1.234" dibaca 1234 (aturan 13.2).
                $s = str_replace('.', '', $s);
                $converted = true;
            }
            // Bidang desimal dengan satu titik: "1.234" tetap dibaca 1.234.
        }

        $num = (float) ($sign.$s);
        if (! is_finite($num)) {
            return null;
        }

        $warning = $converted
            ? "Angka \"{$original}\" dikonversi menjadi ".($isIntegerField ? (string) (int) round($num) : rtrim(rtrim(number_format($num, 6, '.', ''), '0'), '.')).'.'
            : null;

        return ['value' => $num, 'warning' => $warning];
    }

    private static function normalizeFloatArray(mixed $raw, int $count, string $field, array &$warnings): mixed
    {
        if (! is_array($raw) || count($raw) !== $count) {
            return $raw;
        }
        $out = [];
        foreach (array_values($raw) as $i => $val) {
            // Pada tabel Excel dinas, sel kosong atau tanda "-" berarti 0 km.
            if ($val === null || (is_string($val) && in_array(trim($val), ['', '-', '—', '–', 'nihil'], true))) {
                $out[$i] = 0.0;

                continue;
            }
            $parsed = self::parseDecimal($val, $w);
            if ($w !== null) {
                $warnings[] = ['field' => $field, 'message' => $w];
            }
            // Pembulatan 6 digit membuang sisa galat pecahan Excel (0.6400000000000001 menjadi 0.64).
            $out[$i] = $parsed !== null ? round($parsed, 6) : $val;
        }

        return $out;
    }

    private static function isAllNonNegativeFloats(mixed $values): bool
    {
        if (! is_array($values) || ! $values) {
            return false;
        }
        foreach ($values as $v) {
            if (! is_float($v) && ! is_int($v)) {
                return false;
            }
            if (! is_finite((float) $v) || (float) $v < 0) {
                return false;
            }
        }

        return true;
    }

    /** Menyesuaikan komponen terbesar agar jumlah persis sama dengan panjang (selisih <= 0,01 km). */
    private static function adjustSumWithinTolerance(array $values, float $target): array
    {
        $adjusted = array_map('floatval', $values);
        $diff = round($target - array_sum($adjusted), 3);

        $bestIdx = 0;
        $bestVal = -1.0;
        foreach ($adjusted as $idx => $v) {
            if ($v > $bestVal) {
                $bestVal = $v;
                $bestIdx = $idx;
            }
        }

        if ($adjusted[$bestIdx] + $diff >= 0.0) {
            $adjusted[$bestIdx] = round($adjusted[$bestIdx] + $diff, 3);

            return $adjusted;
        }

        // Bila selisih negatif sedikit melebihi komponen terbesar, kurangi secara berurutan.
        $remaining = -$diff;
        foreach ($adjusted as $idx => $v) {
            if ($remaining <= 0.0) {
                break;
            }
            $take = min($v, $remaining);
            $adjusted[$idx] = round($v - $take, 3);
            $remaining = round($remaining - $take, 3);
        }

        return $adjusted;
    }

    private static function fmtKm(float $value): string
    {
        $formatted = number_format($value, 3, ',', '.');
        $formatted = rtrim($formatted, '0');

        return str_ends_with($formatted, ',') ? $formatted.'00' : (strlen(explode(',', $formatted)[1] ?? '') === 1 ? $formatted.'0' : $formatted);
    }

    private static function rawLabel(mixed $raw): string
    {
        if (is_scalar($raw)) {
            return trim((string) $raw);
        }

        return gettype($raw);
    }
}
