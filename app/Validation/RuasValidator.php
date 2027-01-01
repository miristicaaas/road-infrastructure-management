<?php

declare(strict_types=1);

namespace App\Validation;

use App\HttpException;

final class RuasValidator
{
    private const TOLERANSI_KM = 0.002;

    public static function validateId(mixed $value): int
    {
        $id = filter_var($value, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 4294967295],
        ]);
        if ($id === false) {
            throw new HttpException(422, 'Data tidak valid.', ['id' => 'No. ruas harus bilangan bulat 1 sampai 4294967295.']);
        }

        return $id;
    }

    /** @return array data bersih siap simpan; melempar HttpException 422 bila tidak valid */
    public static function validate(array $in): array
    {
        $err = [];

        $nama = Rules::maxLength(trim((string) ($in['nama'] ?? '')), 150, 'nama', $err);
        if ($nama === '') {
            $err['nama'] = 'Nama ruas wajib diisi.';
        }

        $akses = strtoupper((string) ($in['akses'] ?? 'N'));
        if (mb_strlen($akses, 'UTF-8') > 1) {
            $err['akses'] = 'Maksimal 1 karakter.';
        } elseif (! preg_match('/^[A-Z]$/', $akses)) {
            $err['akses'] = 'Kode akses harus satu huruf.';
        }

        $panjang = Rules::number($in['panjang'] ?? null, 99999.999);
        $lebar = Rules::number($in['lebar'] ?? null, 9999.99);
        if ($panjang === null || $panjang <= 0) {
            $err['panjang'] = 'Panjang harus angka lebih dari 0 dan maksimal 99999.999.';
        }
        if ($lebar === null || $lebar <= 0) {
            $err['lebar'] = 'Lebar harus angka lebih dari 0 dan maksimal 9999.99.';
        }

        $perkerasan = Rules::numbers($in['perkerasan'] ?? null, 5);
        $kondisi = Rules::numbers($in['kondisi'] ?? null, 4);
        foreach (['perkerasan' => $perkerasan, 'kondisi' => $kondisi] as $field => $values) {
            if ($values === null) {
                $err[$field] = 'Isi semua nilai dengan angka nol atau lebih.';
            } elseif ($panjang !== null && abs(array_sum($values) - $panjang) > self::TOLERANSI_KM) {
                $err[$field] = 'Jumlah harus sama dengan panjang ruas.';
            }
        }

        $kecamatan = Rules::kecamatan($in, $err);
        $maps = Rules::mapsUrl($in, $err);
        [$lat, $lng] = Rules::coordinates($in, $err);
        $lhr = Rules::maxLength(trim((string) ($in['lhr'] ?? '')), 50, 'lhr', $err);

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'nama' => $nama, 'kecamatan' => $kecamatan, 'akses' => $akses,
            'panjang' => $panjang, 'lebar' => $lebar,
            'perkerasan' => $perkerasan, 'kondisi' => $kondisi,
            'lhr' => $lhr,
            'keterangan' => trim((string) ($in['keterangan'] ?? '')),
            'maps_url' => $maps, 'lat' => $lat, 'lng' => $lng,
        ];
    }
}
