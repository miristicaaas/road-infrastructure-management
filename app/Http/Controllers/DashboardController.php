<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Auth;
use App\Domain\DashboardStats;
use App\HttpException;
use App\Repository\DashboardRepository;
use App\Repository\TahunRepository;
use App\Validation\TahunValidator;

final class DashboardController extends Controller
{
    public function __construct(
        private DashboardRepository $repo = new DashboardRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    /**
     * GET /api/dashboard
     *   ?tahun=2026&pembanding=2025
     *   &mode=tahun|rentang|semua
     *   &dari=2024&sampai=2026
     */
    public function index(): array
    {
        Auth::require();
        $yearsDesc = $this->tahun->listYears();
        $yearsAsc = array_reverse($yearsDesc);
        $latest = $yearsDesc[0] ?? 2026;

        $mode = trim((string) (request()->query()['mode'] ?? 'tahun'));
        if (! in_array($mode, ['tahun', 'rentang', 'semua'], true)) {
            throw new HttpException(422, 'Data tidak valid.', ['mode' => 'Mode periode harus tahun, rentang, atau semua.']);
        }

        $activeYear = TahunValidator::validateYear(request()->query()['tahun'] ?? $latest, $yearsDesc, 'tahun');

        $compareYear = null;
        if (array_key_exists('pembanding', request()->query())) {
            $rawCompare = trim((string) request()->query()['pembanding']);
            if ($rawCompare !== '' && $rawCompare !== 'none') {
                $compareYear = TahunValidator::validateYear($rawCompare, $yearsDesc, 'pembanding');
                if ($compareYear === $activeYear) {
                    $compareYear = null;
                }
            }
        } else {
            foreach ($yearsDesc as $candidate) {
                if ($candidate < $activeYear) {
                    $compareYear = $candidate;
                    break;
                }
            }
        }

        $rangeFrom = $yearsAsc[0] ?? $activeYear;
        $rangeTo = $yearsDesc[0] ?? $activeYear;
        if ($mode === 'rentang') {
            $rangeFrom = TahunValidator::validateYear(request()->query()['dari'] ?? $rangeFrom, $yearsDesc, 'dari');
            $rangeTo = TahunValidator::validateYear(request()->query()['sampai'] ?? $rangeTo, $yearsDesc, 'sampai');
            if ($rangeFrom > $rangeTo) {
                throw new HttpException(422, 'Data tidak valid.', [
                    'sampai' => 'Tahun akhir tidak boleh lebih kecil dari tahun awal.',
                ]);
            }
        }

        $trendYears = $mode === 'rentang'
            ? array_values(array_filter($yearsAsc, static fn (int $y): bool => $y >= $rangeFrom && $y <= $rangeTo))
            : $yearsAsc;

        // Ambil seluruh data tahunan untuk daftar tahun yang dibutuhkan (sekali query per tabel).
        $neededYears = array_values(array_unique(array_filter([$activeYear, $compareYear, ...$trendYears])));
        $allRuas = $this->repo->ruasByYears($neededYears);
        $allJbt = $this->repo->jembatanByYears($neededYears);
        $allTrotoar = $this->repo->trotoarByYears($neededYears);
        $allRiwayatTrotoar = $this->repo->riwayatTrotoarDenganKondisi($neededYears);

        $groupByYear = static function (array $rows, string $field = 'tahun'): array {
            $map = [];
            foreach ($rows as $row) {
                $map[(int) $row[$field]][] = $row;
            }

            return $map;
        };

        $ruasByYear = $groupByYear($allRuas);
        $jbtByYear = $groupByYear($allJbt);
        $trotoarByYear = $groupByYear($allTrotoar);
        $riwTrotoarByYear = $groupByYear($allRiwayatTrotoar, 'trotoar_tahun');

        $ruasActive = DashboardStats::summarizeRuas($ruasByYear[$activeYear] ?? []);
        $jbtActive = DashboardStats::summarizeJembatan($jbtByYear[$activeYear] ?? []);

        // Untuk mode rentang/semua, trotoar (yang bersifat kegiatan per tahun) bermakna dijumlahkan lintas periode.
        $trotoarPeriodRows = match ($mode) {
            'rentang' => array_merge(...array_map(static fn (int $y) => $trotoarByYear[$y] ?? [], $trendYears)),
            'semua' => $allTrotoar,
            default => $trotoarByYear[$activeYear] ?? [],
        };
        $riwTrotoarPeriodRows = match ($mode) {
            'rentang' => array_merge(...array_map(static fn (int $y) => $riwTrotoarByYear[$y] ?? [], $trendYears)),
            'semua' => $allRiwayatTrotoar,
            default => $riwTrotoarByYear[$activeYear] ?? [],
        };
        $trotoarActive = DashboardStats::summarizeTrotoar($trotoarPeriodRows, $riwTrotoarPeriodRows);

        $ruasCompare = $compareYear !== null ? DashboardStats::summarizeRuas($ruasByYear[$compareYear] ?? []) : null;
        $jbtCompare = $compareYear !== null ? DashboardStats::summarizeJembatan($jbtByYear[$compareYear] ?? []) : null;
        $trotoarCompare = ($compareYear !== null && $mode === 'tahun')
            ? DashboardStats::summarizeTrotoar($trotoarByYear[$compareYear] ?? [], $riwTrotoarByYear[$compareYear] ?? [])
            : null;

        $ruasActive['selisih'] = DashboardStats::diffRuas($ruasActive, $ruasCompare);
        $jbtActive['selisih'] = DashboardStats::diffJembatan($jbtActive, $jbtCompare);
        $trotoarActive['selisih'] = DashboardStats::diffTrotoar($trotoarActive, $trotoarCompare);

        $trenTahunan = [];
        foreach ($trendYears as $y) {
            $rSum = DashboardStats::summarizeRuas($ruasByYear[$y] ?? []);
            $jSum = DashboardStats::summarizeJembatan($jbtByYear[$y] ?? []);
            $tSum = DashboardStats::summarizeTrotoar($trotoarByYear[$y] ?? []);
            $trenTahunan[] = [
                'tahun' => $y,
                'ruas' => [
                    'has_data' => $rSum['has_data'],
                    'jumlah' => $rSum['jumlah'],
                    'total_km' => $rSum['total_km'],
                    'mantap_km' => $rSum['mantap_km'],
                    'mantap_pct' => $rSum['mantap_pct'],
                    'kondisi_km' => $rSum['kondisi_km'],
                ],
                'jembatan' => [
                    'has_data' => $jSum['has_data'],
                    'jumlah' => $jSum['jumlah'],
                    'baik' => $jSum['baik'],
                    'sedang' => $jSum['sedang'],
                    'rusak_total' => $jSum['rusak_total'],
                ],
                'trotoar' => [
                    'has_data' => $tSum['has_data'],
                    'jumlah' => $tSum['jumlah'],
                    'total_panjang_m' => $tSum['total_panjang_m'],
                ],
            ];
        }

        $riwayatTrend = $mode === 'rentang'
            ? $this->repo->riwayatTrendSql($rangeFrom, $rangeTo)
            : $this->repo->riwayatTrendSql();

        return [
            'mode' => $mode,
            'tahun_aktif' => $activeYear,
            'tahun_pembanding' => $compareYear,
            'rentang' => ['dari' => $rangeFrom, 'sampai' => $rangeTo],
            'tahun_tersedia' => $yearsDesc,
            'ruas' => $ruasActive,
            'jembatan' => $jbtActive,
            'trotoar' => $trotoarActive,
            'pembanding' => $compareYear === null ? null : [
                'tahun' => $compareYear,
                'ruas' => $ruasCompare,
                'jembatan' => $jbtCompare,
                'trotoar' => $trotoarCompare,
            ],
            'tren_tahunan' => $trenTahunan,
            'tren_penanganan' => $riwayatTrend,
            'kelengkapan' => [
                'ruas_tanpa_koordinat' => $ruasActive['kelengkapan']['tanpa_koordinat'],
                'ruas_lhr_kosong' => $ruasActive['kelengkapan']['lhr_kosong'],
                'jembatan_tanpa_koordinat' => $jbtActive['kelengkapan']['tanpa_koordinat'],
                'jembatan_tanpa_ruas' => $jbtActive['kelengkapan']['tanpa_ruas'],
            ],
            'sumber_data' => [
                'ringkasan' => $mode === 'tahun'
                    ? "Statistik ruas, jembatan, dan trotoar dihitung di server dari data tahun {$activeYear}."
                    : ($mode === 'rentang'
                        ? "Statistik kondisi ruas & jembatan memakai tahun acuan {$activeYear}; tren dan total trotoar mencakup rentang {$rangeFrom}–{$rangeTo}."
                        : "Statistik kondisi ruas & jembatan memakai tahun acuan {$activeYear}; tren dan total trotoar mencakup seluruh periode terdaftar."),
                'catatan_riwayat' => 'Catatan kegiatan yang disimpan otomatis menyinkronkan perubahan kondisi ke data Ruas Jalan, Jembatan, atau Trotoar pada tahun terkait.',
            ],
        ];
    }
}
