<?php

declare(strict_types=1);

namespace App\Support;

/** Akses terpusat ke wilayah kerja instansi (config/wilayah.php, diatur lewat .env). */
final class Wilayah
{
    /** @return list<string> */
    public static function kecamatan(): array
    {
        return array_values((array) config('wilayah.kecamatan', []));
    }

    /** Kode wilayah NN.NN, mis. "99.99". */
    public static function kode(): string
    {
        return (string) config('wilayah.kode', '99.99');
    }

    /** Pola nomor jembatan tanpa pembatas regex, dipakai juga pada batasan route. */
    public static function polaKodeJembatan(): string
    {
        return preg_quote(self::kode(), '/').'\.(?:\d{3}|JPO)\.\d{3}';
    }

    /** Data yang disematkan di halaman untuk dibaca public/js/core/wilayah.js. */
    public static function untukPeramban(): array
    {
        return [
            'provinsi' => (string) config('wilayah.provinsi', ''),
            'kode' => self::kode(),
            'kecamatan' => self::kecamatan(),
            'pusat_peta' => config('wilayah.pusat_peta'),
            'zoom_peta' => config('wilayah.zoom_peta'),
            'batas' => config('wilayah.batas'),
        ];
    }
}
