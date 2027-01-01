<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Auth;
use App\Repository\PengaturanRepository;
use App\Repository\RiwayatRepository;
use App\Validation\RiwayatValidator;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;

final class PemeliharaanReportController extends Controller
{
    private const BULAN = [
        1 => 'Januari', 2 => 'Februari', 3 => 'Maret', 4 => 'April',
        5 => 'Mei', 6 => 'Juni', 7 => 'Juli', 8 => 'Agustus',
        9 => 'September', 10 => 'Oktober', 11 => 'November', 12 => 'Desember',
    ];

    private const LABEL_OBJEK = [
        'ruas' => 'Ruas Jalan',
        'jbt' => 'Jembatan',
        'trotoar' => 'Trotoar',
    ];

    private const LABEL_KONDISI = [
        'ruas' => ['Baik', 'Sedang', 'Rusak Ringan', 'Rusak Berat'],
        'jbt' => ['Baik', 'Sedang', 'Sedang', 'Rusak Ringan', 'Rusak Berat/Runtuh', 'Runtuh'],
        'trotoar' => ['Baik', 'Sedang', 'Rusak Ringan', 'Rusak Berat'],
    ];

    private const KONDISI_TONE = [
        'ruas' => ['b', 's', 'r', 'x'],
        'jbt' => ['b', 's', 's', 'r', 'x', 'x'],
        'trotoar' => ['b', 's', 'r', 'x'],
    ];

    public function __construct(
        private RiwayatRepository $riwayat = new RiwayatRepository,
        private PengaturanRepository $pengaturan = new PengaturanRepository,
    ) {}

    /** GET /laporan/pemeliharaan — Laporan Rekapitulasi Pemeliharaan siap cetak / simpan PDF */
    public function rekap(): View|RedirectResponse
    {
        $user = Auth::user();
        if ($user === null || ! empty($user['must_change_password'])) {
            return redirect('/#login');
        }

        $q = request()->query();
        $filter = [
            'tahun' => trim((string) ($q['tahun'] ?? '')),
            'kecamatan' => trim((string) ($q['kecamatan'] ?? '')),
            'objek' => in_array((string) ($q['objek'] ?? ''), ['ruas', 'jbt', 'trotoar'], true) ? (string) $q['objek'] : '',
            'jenis' => trim((string) ($q['jenis'] ?? '')),
            'q' => trim((string) ($q['q'] ?? '')),
            'has_foto' => (string) ($q['hanya_foto'] ?? '') === '1',
        ];

        $rows = array_map([self::class, 'decorateRow'], $this->riwayat->all($filter));
        $sertakanFoto = (string) ($q['foto'] ?? '1') !== '0';
        $orientasi = (string) ($q['orientasi'] ?? 'portrait') === 'landscape' ? 'landscape' : 'portrait';
        $autoprint = (string) ($q['autoprint'] ?? '0') === '1';

        $stats = [
            'total_kegiatan' => count($rows),
            'ruas_count' => 0,
            'jbt_count' => 0,
            'trotoar_count' => 0,
            'total_panjang_km' => 0.0,
            'total_nilai' => 0,
            'dengan_foto' => 0,
            'total_foto' => 0,
        ];
        foreach ($rows as $row) {
            if ($row['objek'] === 'ruas') {
                $stats['ruas_count']++;
                $stats['total_panjang_km'] += (float) $row['panjang'];
            } elseif ($row['objek'] === 'jbt') {
                $stats['jbt_count']++;
            } else {
                $stats['trotoar_count']++;
            }
            $stats['total_nilai'] += (int) $row['nilai'];
            $stats['total_foto'] += $row['jumlah_foto'];
            if ($row['jumlah_foto'] > 0) {
                $stats['dengan_foto']++;
            }
        }

        $rowsWithFoto = array_values(array_filter($rows, static fn (array $r): bool => $r['jumlah_foto'] > 0));

        $filterSummary = [];
        if ($filter['tahun'] !== '') {
            $filterSummary[] = 'Tahun '.$filter['tahun'];
        }
        if ($filter['objek'] !== '') {
            $filterSummary[] = 'Objek: '.(self::LABEL_OBJEK[$filter['objek']] ?? $filter['objek']);
        }
        if ($filter['kecamatan'] !== '') {
            $filterSummary[] = 'Kecamatan '.$filter['kecamatan'];
        }
        if ($filter['jenis'] !== '') {
            $filterSummary[] = 'Jenis: '.$filter['jenis'];
        }
        if ($filter['q'] !== '') {
            $filterSummary[] = 'Kata kunci: "'.$filter['q'].'"';
        }
        if ($filter['has_foto']) {
            $filterSummary[] = 'Hanya yang memiliki foto';
        }

        $toggleParams = array_merge($q, [
            'orientasi' => $orientasi === 'landscape' ? 'portrait' : 'landscape',
            'autoprint' => '0',
        ]);
        $toggleOrientasiUrl = '/laporan/pemeliharaan?'.http_build_query($toggleParams);

        return view('reports.pemeliharaan-rekap', [
            'instansi' => $this->pengaturan->get(),
            'user' => $user,
            'rows' => $rows,
            'rowsWithFoto' => $rowsWithFoto,
            'stats' => $stats,
            'filter' => $filter,
            'filterSummary' => $filterSummary ? implode(' · ', $filterSummary) : 'Seluruh Data Kegiatan',
            'sertakanFoto' => $sertakanFoto,
            'orientasi' => $orientasi,
            'toggleOrientasiUrl' => $toggleOrientasiUrl,
            'autoprint' => $autoprint,
            'pengesahan' => self::extractPengesahan($q),
            'printedAt' => self::formatTanggalSekarang(),
        ]);
    }

    /** GET /laporan/pemeliharaan/{id} — Laporan Detail Satu Kegiatan Pemeliharaan beserta seluruh fotonya */
    public function detail(int|string $id): View|RedirectResponse
    {
        $user = Auth::user();
        if ($user === null || ! empty($user['must_change_password'])) {
            return redirect('/#login');
        }

        $id = (int) $id;
        $raw = $this->riwayat->find($id);
        if ($raw === null) {
            abort(404, 'Data kegiatan tidak ditemukan.');
        }

        $q = request()->query();
        $item = self::decorateRow($raw);
        $dokumen = $this->riwayat->linkedDocuments($id);
        $autoprint = (string) ($q['autoprint'] ?? '0') === '1';

        return view('reports.pemeliharaan-detail', [
            'instansi' => $this->pengaturan->get(),
            'user' => $user,
            'item' => $item,
            'dokumen' => $dokumen,
            'autoprint' => $autoprint,
            'pengesahan' => self::extractPengesahan($q),
            'printedAt' => self::formatTanggalSekarang(),
        ]);
    }

    private static function decorateRow(array $r): array
    {
        $objek = (string) ($r['objek'] ?? 'ruas');
        $labels = self::LABEL_KONDISI[$objek] ?? self::LABEL_KONDISI['ruas'];
        $tones = self::KONDISI_TONE[$objek] ?? self::KONDISI_TONE['ruas'];
        $sbl = $r['kondisi_sebelum'];
        $ssd = $r['kondisi_sesudah'];

        $sblLabel = $sbl !== null ? ($labels[$sbl] ?? (string) $sbl) : null;
        $ssdLabel = $ssd !== null ? ($labels[$ssd] ?? (string) $ssd) : null;
        $sblTone = $sbl !== null ? ($tones[$sbl] ?? 'n') : 'n';
        $ssdTone = $ssd !== null ? ($tones[$ssd] ?? 'n') : 'n';

        if ($sblLabel === null && $ssdLabel === null) {
            $kondisiText = '—';
        } elseif ($sblLabel === null) {
            $kondisiText = '→ '.$ssdLabel;
        } elseif ($ssdLabel === null) {
            $kondisiText = $sblLabel;
        } else {
            $kondisiText = $sblLabel.' → '.$ssdLabel;
        }

        $r['objek_label'] = self::LABEL_OBJEK[$objek] ?? $objek;
        $r['kondisi_sebelum_label'] = $sblLabel;
        $r['kondisi_sesudah_label'] = $ssdLabel;
        $r['kondisi_sebelum_tone'] = $sblTone;
        $r['kondisi_sesudah_tone'] = $ssdTone;
        $r['kondisi_ringkas'] = $kondisiText;
        $r['nilai_formatted'] = self::formatRupiah((int) ($r['nilai'] ?? 0));
        $r['panjang_formatted'] = $objek === 'ruas'
            ? number_format((float) ($r['panjang'] ?? 0), 2, ',', '.').' km'
            : '—';

        foreach (RiwayatValidator::KATEGORI_FOTO as $kategori) {
            $r['foto_'.$kategori] = array_values(array_filter($r['foto'], static fn (array $f): bool => $f['kategori'] === $kategori));
        }
        $r['jumlah_foto'] = count($r['foto']);
        $ada = array_filter(['sebelum', 'sesudah'], static fn (string $k): bool => $r['foto_'.$k] !== []);
        $r['judul_foto'] = $ada
            ? 'Dokumentasi Foto '.implode(' & ', array_map('ucfirst', $ada)).' Kegiatan'
            : 'Lampiran Foto Kegiatan';

        return $r;
    }

    /** @return array{tanggal: string, jabatan: string, nama_pejabat: string, nip: string, tampil: bool} */
    private static function extractPengesahan(array $q): array
    {
        $tanggal = mb_substr(trim((string) ($q['tanggal'] ?? '')), 0, 80);
        $jabatan = mb_substr(trim((string) ($q['jabatan'] ?? '')), 0, 140);
        $nama = mb_substr(trim((string) ($q['nama_pejabat'] ?? '')), 0, 120);
        $nip = mb_substr(trim((string) ($q['nip'] ?? '')), 0, 60);

        return [
            'tanggal' => $tanggal !== '' ? $tanggal : self::formatTanggalSekarang(false),
            'jabatan' => $jabatan,
            'nama_pejabat' => $nama,
            'nip' => $nip,
            'tampil' => $jabatan !== '' || $nama !== '',
        ];
    }

    public static function formatRupiah(int $nilai): string
    {
        if ($nilai <= 0) {
            return '—';
        }

        return 'Rp '.number_format($nilai, 0, ',', '.');
    }

    private static function formatTanggalSekarang(bool $withTime = true): string
    {
        $ts = time();
        $day = (int) date('j', $ts);
        $month = self::BULAN[(int) date('n', $ts)] ?? date('F', $ts);
        $year = date('Y', $ts);
        if (! $withTime) {
            return "{$day} {$month} {$year}";
        }

        return "{$day} {$month} {$year}, ".date('H:i', $ts).' WIB';
    }
}
