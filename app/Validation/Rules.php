<?php

declare(strict_types=1);

namespace App\Validation;

use App\Support\Wilayah;

/** Aturan validasi yang dipakai bersama oleh banyak modul. */
final class Rules
{
    public static function number(mixed $v, ?float $max = null): ?float
    {
        if (! is_numeric($v)) {
            return null;
        }
        $number = (float) $v;
        if (! is_finite($number) || ($max !== null && $number > $max)) {
            return null;
        }

        return $number;
    }

    /** @return float[]|null daftar angka >= 0 dengan jumlah elemen tertentu */
    public static function numbers(mixed $v, int $count): ?array
    {
        if (! is_array($v) || count($v) !== $count) {
            return null;
        }
        $out = [];
        foreach ($v as $n) {
            $number = self::number($n);
            if ($number === null || $number < 0) {
                return null;
            }
            $out[] = $number;
        }

        return $out;
    }

    public static function maxLength(string $value, int $max, string $field, array &$err): string
    {
        if (mb_strlen($value, 'UTF-8') > $max) {
            $err[$field] = "Maksimal $max karakter.";
        }

        return $value;
    }

    public static function kecamatan(array $in, array &$err): string
    {
        $value = (string) ($in['kecamatan'] ?? '');
        if (mb_strlen($value, 'UTF-8') > 40) {
            $err['kecamatan'] = 'Maksimal 40 karakter.';
        } elseif (! in_array($value, Wilayah::kecamatan(), true)) {
            $err['kecamatan'] = 'Kecamatan tidak valid.';
        }

        return $value;
    }

    public static function mapsUrl(array $in, array &$err): string
    {
        $value = trim((string) ($in['maps_url'] ?? ''));
        if ($value !== '' && ! preg_match('#^https?://\S+$#i', $value)) {
            $err['maps_url'] = 'Tautan peta harus diawali http:// atau https://.';
        }
        self::maxLength($value, 500, 'maps_url', $err);

        return $value;
    }

    /** @return array{0: ?float, 1: ?float} [lat, lng] */
    public static function coordinates(array $in, array &$err): array
    {
        $lat = self::number($in['lat'] ?? null);
        $lng = self::number($in['lng'] ?? null);
        if (($lat === null) !== ($lng === null)) {
            $err['lat'] = 'Isi lintang dan bujur, atau kosongkan keduanya.';
        } elseif ($lat !== null && (abs($lat) > 90 || abs($lng) > 180)) {
            $err['lat'] = 'Koordinat di luar jangkauan.';
        }

        return [$lat, $lng];
    }
}
