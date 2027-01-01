<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Database;
use App\Repository\JembatanRepository;
use App\Repository\RiwayatRepository;
use App\Repository\RuasRepository;
use App\Repository\TrotoarRepository;
use App\Support\Wilayah;
use Illuminate\Console\Command;

/** Mengisi database kosong dengan data FIKTIF agar dashboard, peta, dan laporan bisa langsung dicoba. */
final class DataDemoCommand extends Command
{
    protected $signature = 'sijalan:demo';

    protected $description = 'Mengisi data contoh fiktif pada database yang masih kosong';

    private const NAMA = [
        'Melati', 'Kenanga', 'Mawar', 'Anggrek', 'Cempaka', 'Dahlia', 'Flamboyan', 'Teratai', 'Bougenville', 'Kamboja',
        'Akasia', 'Cendana', 'Jati', 'Meranti', 'Pinus', 'Mahoni', 'Trembesi', 'Ketapang', 'Merpati', 'Kutilang',
        'Cendrawasih', 'Rajawali', 'Kasuari', 'Elang',
    ];

    public function handle(
        RuasRepository $ruas,
        JembatanRepository $jembatan,
        TrotoarRepository $trotoar,
        RiwayatRepository $riwayat,
    ): int {
        if (app()->environment('production')) {
            $this->error('Data demo tidak boleh diisi di server produksi.');

            return self::FAILURE;
        }
        $kecamatan = Wilayah::kecamatan();
        if ($kecamatan === []) {
            $this->error('Isi WILAYAH_KECAMATAN di .env terlebih dahulu.');

            return self::FAILURE;
        }
        $pdo = Database::pdo();
        foreach (['ruas', 'jembatan', 'trotoar', 'riwayat'] as $tabel) {
            if ((int) $pdo->query("SELECT COUNT(*) FROM {$tabel}")->fetchColumn() > 0) {
                $this->error("Tabel {$tabel} sudah berisi data. Data demo hanya untuk database kosong.");

                return self::FAILURE;
            }
        }

        // Benih tetap: hasilnya selalu sama di setiap pemasangan.
        mt_srand(2027);
        $kini = (int) date('Y');
        $lalu = $kini - 1;
        foreach ([$lalu, $kini] as $t) {
            $pdo->prepare("INSERT IGNORE INTO tahun_inventaris (tahun, keterangan) VALUES (?, 'Data demo')")->execute([$t]);
        }
        [$lat, $lng] = config('wilayah.pusat_peta');
        if ((int) config('wilayah.zoom_peta') < 9) {
            [$lat, $lng] = [-6.9, 107.6]; // Pusat peta belum diatur; titik acak di daratan.
        }
        $acak = static fn (float $min, float $maks, int $desimal = 2): float => round($min + (mt_rand() / mt_getrandmax()) * ($maks - $min), $desimal);

        foreach ([$lalu, $kini] as $t) {
            mt_srand(2027);
            $itemRuas = [];
            foreach (self::NAMA as $i => $nama) {
                $panjang = $acak(0.4, 4.5);
                $rusak = round($panjang * $acak(0, 0.3), 2);
                if ($t === $kini && $i % 3 === 0) {
                    $rusak = 0.0; // Sebagian ruas sudah ditangani tahun ini.
                }
                $sedang = round(($panjang - $rusak) * $acak(0, 0.4), 2);
                $berat = round($rusak * 0.4, 2);
                $beton = $i % 4 === 0 ? round($panjang * 0.5, 2) : 0.0;
                $itemRuas[] = ['id' => $i + 1, 'data' => [
                    'nama' => "Jl. {$nama} Raya", 'kecamatan' => $kecamatan[$i % count($kecamatan)],
                    'akses' => ['N', 'P', 'K'][$i % 3], 'panjang' => $panjang, 'lebar' => $acak(4, 12, 1),
                    'perkerasan' => [round($panjang - $beton, 2), 0, $beton, 0, 0],
                    'kondisi' => [round($panjang - $rusak - $sedang, 2), $sedang, round($rusak - $berat, 2), $berat],
                    'lhr' => (string) mt_rand(500, 9000), 'keterangan' => 'Data demo fiktif', 'maps_url' => '',
                    'lat' => round($lat + $acak(-0.045, 0.045, 5), 6), 'lng' => round($lng + $acak(-0.045, 0.045, 5), 6),
                ]];
            }
            $ruas->upsertBatchForYear($t, $itemRuas);

            $itemJembatan = [];
            for ($i = 1; $i <= 10; $i++) {
                $induk = $itemRuas[$i * 2 - 1];
                $nilai = [0, 0, 1, 0, 3, 0, 1, 4, 0, 1][$i - 1];
                $nilai = $t === $kini && $nilai === 4 ? 0 : $nilai;
                $itemJembatan[] = ['no' => sprintf('%s.%03d.001', Wilayah::kode(), $induk['id']), 'data' => [
                    'nama' => 'Jembatan '.self::NAMA[$induk['id'] - 1], 'ruas_id' => $induk['id'],
                    'kecamatan' => $induk['data']['kecamatan'], 'panjang' => $acak(6, 45, 1), 'lebar' => $acak(4, 9, 1),
                    'bentang' => mt_rand(1, 3), 'tipe' => ['G', 'B', 'T', 'TA'], 'kondisi' => [$nilai, 0, 0, min(1, $nilai)],
                    'tipe_struktur' => 'Beton', 'sta' => '0+'.sprintf('%03d', mt_rand(50, 900)), 'maps_url' => '',
                    'lat' => round($induk['data']['lat'] + 0.002, 6), 'lng' => round($induk['data']['lng'] + 0.002, 6),
                ]];
            }
            $jembatan->upsertBatchForYear($t, $itemJembatan);

            $itemTrotoar = [];
            for ($i = 1; $i <= 6; $i++) {
                $induk = $itemRuas[$i * 3 - 1]['data'];
                $itemTrotoar[] = [
                    'tahun' => $t, 'no' => $i, 'jalan' => $induk['nama'], 'kecamatan' => $induk['kecamatan'],
                    'kegiatan' => "Pembangunan Trotoar {$induk['nama']}", 'nilai' => mt_rand(150, 900) * 1_000_000,
                    'pelaksana' => 'CV Contoh Fiktif', 'panjang' => $acak(80, 600, 0), 'lebar' => '1,5 m', 'kondisi' => [0, 0, 1, 0, 2, 0][$i - 1],
                ];
            }
            $trotoar->upsertBatch($itemTrotoar);
        }

        $jenis = ['Pemeliharaan Rutin', 'Pemeliharaan Berkala', 'Rehabilitasi', 'Peningkatan'];
        $kegiatan = [];
        for ($i = 0; $i < 12; $i++) {
            $id = ($i * 3) % 24 + 1;
            $kegiatan[] = ['id' => null, 'data' => [
                'objek' => 'ruas', 'ruas_id' => $id, 'jembatan_no' => null, 'trotoar_tahun' => null, 'trotoar_no' => null,
                'tahun' => $i < 8 ? $kini : $lalu, 'jenis' => $jenis[$i % 4], 'panjang' => $acak(0.2, 1.5),
                'lokasi' => 'Sta. 0+000 s.d. 0+500', 'uraian' => 'Kegiatan demo fiktif pada Jl. '.self::NAMA[$id - 1].' Raya',
                'sumber_dana' => 'APBD', 'nilai' => mt_rand(100, 2500) * 1_000_000, 'kontraktor' => 'CV Contoh Fiktif',
                'kondisi_sebelum' => 2, 'kondisi_sesudah' => 0,
            ]];
        }
        $riwayat->upsertBatch($kegiatan);

        $this->info("Data demo fiktif siap: 24 ruas, 10 jembatan, 6 trotoar per tahun ({$lalu}-{$kini}), dan 12 kegiatan.");
        $this->line('Sebelum memakai data asli, buat ulang database dari database/sql/schema.sql.');

        return self::SUCCESS;
    }
}
