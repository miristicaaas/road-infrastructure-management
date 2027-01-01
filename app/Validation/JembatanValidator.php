<?php

declare(strict_types=1);

namespace App\Validation;

use App\HttpException;
use App\Support\Wilayah;

final class JembatanValidator
{
    public static function assertKode(string $no): void
    {
        if (mb_strlen($no, 'UTF-8') > 16) {
            throw new HttpException(422, 'Data tidak valid.', ['no' => 'Maksimal 16 karakter.']);
        }
        if (! preg_match('/^'.Wilayah::polaKodeJembatan().'$/', $no)) {
            throw new HttpException(422, 'Data tidak valid.', [
                'no' => 'Format No. jembatan harus '.Wilayah::kode().'.NNN.SSS (NNN nomor ruas atau JPO, SSS nomor urut).',
            ]);
        }
    }

    /** @param ?list<int> $allowedYears daftar tahun dari database (Kelola Tahun Inventaris) */
    public static function validateYear(mixed $value, ?array $allowedYears = null): int
    {
        return TahunValidator::validateYear($value, $allowedYears);
    }

    /** @return array data bersih siap simpan; melempar HttpException 422 bila tidak valid */
    public static function validate(array $in): array
    {
        $err = [];

        $nama = Rules::maxLength(trim((string) ($in['nama'] ?? '')), 150, 'nama', $err);
        if ($nama === '') {
            $err['nama'] = 'Nama jembatan wajib diisi.';
        }

        $panjang = Rules::number($in['panjang'] ?? null, 999999.99);
        $lebar = Rules::number($in['lebar'] ?? null, 9999.99);
        $bentang = filter_var($in['bentang'] ?? null, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 65535],
        ]);
        if ($panjang === null || $panjang <= 0) {
            $err['panjang'] = 'Panjang harus angka lebih dari 0 dan maksimal 999999.99.';
        }
        if ($lebar === null || $lebar <= 0) {
            $err['lebar'] = 'Lebar harus angka lebih dari 0 dan maksimal 9999.99.';
        }
        if ($bentang === false) {
            $err['bentang'] = 'Jumlah bentang harus bilangan bulat 1 sampai 65535.';
        }

        $tipe = array_map(static fn ($t) => trim((string) $t), (array) ($in['tipe'] ?? []));
        if (count($tipe) !== 4 || in_array('', $tipe, true)) {
            $err['tipe'] = 'Tipe keempat komponen wajib diisi.';
        }

        $kondisi = (array) ($in['kondisi'] ?? []);
        if (count($kondisi) !== 4 || array_filter($kondisi, static fn ($k) => ! in_array($k, [0, 1, 2, 3, 4, 5], true))) {
            $err['kondisi'] = 'Kode kondisi harus 0 sampai 5 untuk keempat komponen.';
        }

        $ruasId = $in['ruas_id'] ?? null;
        if ($ruasId !== null && $ruasId !== '') {
            $ruasId = filter_var($ruasId, FILTER_VALIDATE_INT, [
                'options' => ['min_range' => 1, 'max_range' => 4294967295],
            ]);
            if ($ruasId === false) {
                $err['ruas_id'] = 'Ruas harus bilangan bulat 1 sampai 4294967295.';
            }
        } else {
            $ruasId = null;
        }

        $kecamatan = Rules::kecamatan($in, $err);
        $maps = Rules::mapsUrl($in, $err);
        [$lat, $lng] = Rules::coordinates($in, $err);
        $tipeStruktur = Rules::maxLength(trim((string) ($in['tipe_struktur'] ?? '')), 60, 'tipe_struktur', $err);
        $sta = Rules::maxLength(trim((string) ($in['sta'] ?? '')), 30, 'sta', $err);

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'nama' => $nama, 'ruas_id' => $ruasId, 'kecamatan' => $kecamatan,
            'panjang' => $panjang, 'lebar' => $lebar, 'bentang' => (int) $bentang,
            'tipe' => $tipe, 'kondisi' => array_map('intval', $kondisi),
            'tipe_struktur' => $tipeStruktur,
            'sta' => $sta,
            'maps_url' => $maps, 'lat' => $lat, 'lng' => $lng,
        ];
    }
}
