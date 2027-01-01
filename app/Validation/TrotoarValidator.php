<?php

declare(strict_types=1);

namespace App\Validation;

use App\HttpException;

final class TrotoarValidator
{
    public static function validate(array $in): array
    {
        $err = [];
        $tahun = filter_var($in['tahun'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => TahunValidator::MIN_YEAR, 'max_range' => TahunValidator::MAX_YEAR]]);
        $no = filter_var($in['no'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]);
        if ($tahun === false) {
            $err['tahun'] = 'Tahun harus bilangan bulat '.TahunValidator::MIN_YEAR.' sampai '.TahunValidator::MAX_YEAR.'.';
        }
        if ($no === false) {
            $err['no'] = 'Nomor kegiatan harus bilangan bulat 1 sampai 65535.';
        }

        $jalan = Rules::maxLength(trim((string) ($in['jalan'] ?? '')), 200, 'jalan', $err);
        $kegiatan = Rules::maxLength(trim((string) ($in['kegiatan'] ?? '')), 500, 'kegiatan', $err);
        if ($jalan === '') {
            $err['jalan'] = 'Nama jalan wajib diisi.';
        }
        if ($kegiatan === '') {
            $err['kegiatan'] = 'Kegiatan wajib diisi.';
        }

        $kecamatan = Rules::kecamatan($in, $err);
        $nilai = null;
        if (($in['nilai'] ?? '') !== '' && ($in['nilai'] ?? null) !== null) {
            $nilai = filter_var($in['nilai'], FILTER_VALIDATE_INT, [
                'options' => ['min_range' => 0, 'max_range' => PHP_INT_MAX],
            ]);
            if ($nilai === false) {
                $err['nilai'] = 'Nilai harus bilangan bulat nol atau lebih, atau kosong.';
            }
        }

        $panjang = null;
        if (($in['panjang'] ?? '') !== '' && ($in['panjang'] ?? null) !== null) {
            $panjang = Rules::number($in['panjang'], 999999.99);
            if ($panjang === null || $panjang < 0) {
                $err['panjang'] = 'Panjang harus angka nol sampai 999999.99, atau kosong.';
            }
        }
        $pelaksana = Rules::maxLength(trim((string) ($in['pelaksana'] ?? '')), 150, 'pelaksana', $err);
        $lebar = Rules::maxLength(trim((string) ($in['lebar'] ?? '')), 100, 'lebar', $err);

        $kondisi = 0;
        if (array_key_exists('kondisi', $in) && $in['kondisi'] !== null && trim((string) $in['kondisi']) !== '') {
            $parsedKondisi = filter_var($in['kondisi'], FILTER_VALIDATE_INT, [
                'options' => ['min_range' => 0, 'max_range' => 3],
            ]);
            if ($parsedKondisi === false) {
                $err['kondisi'] = 'Kondisi trotoar harus 0 (Baik), 1 (Sedang), 2 (Rusak Ringan), atau 3 (Rusak Berat).';
            } else {
                $kondisi = (int) $parsedKondisi;
            }
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'tahun' => $tahun, 'no' => $no, 'jalan' => $jalan, 'kecamatan' => $kecamatan,
            'kegiatan' => $kegiatan, 'nilai' => $nilai,
            'pelaksana' => $pelaksana,
            'panjang' => $panjang, 'lebar' => $lebar,
            'kondisi' => $kondisi,
        ];
    }
}
