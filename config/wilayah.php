<?php

declare(strict_types=1);

/*
 * Wilayah kerja instansi. Ubah lewat .env (WILAYAH_*), bukan di berkas ini.
 * Nilai bawaan "Contoh ..." hanya pengganti dan perlu disesuaikan sebelum mengisi data.
 */

$daftar = static fn (string $nilai): array => array_values(array_unique(array_filter(
    array_map('trim', explode(',', $nilai)),
    static fn (string $v): bool => $v !== '',
)));

/** @return ?list<float> tepat $jumlah angka, atau null bila kosong/tidak lengkap */
$angka = static function (string $nilai, int $jumlah): ?array {
    $bagian = array_map('trim', explode(',', $nilai));
    if (count($bagian) !== $jumlah || count(array_filter($bagian, 'is_numeric')) !== $jumlah) {
        return null;
    }

    return array_map('floatval', $bagian);
};

$kode = trim((string) env('WILAYAH_KODE', '99.99'));

return [
    'provinsi' => trim((string) env('WILAYAH_PROVINSI', 'Provinsi Contoh')),

    // Kode provinsi.kabupaten/kota (format NN.NN), awalan nomor jembatan NN.NN.RRR.SSS.
    'kode' => preg_match('/^\d{2}\.\d{2}$/', $kode) === 1 ? $kode : '99.99',

    // Nama kecamatan dipisah koma, masing-masing maksimal 40 karakter.
    'kecamatan' => $daftar((string) env(
        'WILAYAH_KECAMATAN',
        'Contoh Kota,Contoh Selatan,Contoh Utara,Contoh Barat,Contoh Timur,Contoh Tenggara',
    )),

    // Titik tengah peta "lintang,bujur" dan tingkat zoom awal. Bawaan: seluruh Indonesia.
    'pusat_peta' => $angka((string) env('WILAYAH_PUSAT_PETA', ''), 2) ?? [-2.5, 118.0],
    'zoom_peta' => max(1, min(18, (int) env('WILAYAH_ZOOM_PETA', 5))),

    // Batas koordinat "lintang_min,bujur_min,lintang_maks,bujur_maks". Kosong: tanpa pemeriksaan.
    'batas' => $angka((string) env('WILAYAH_BATAS', ''), 4),
];
