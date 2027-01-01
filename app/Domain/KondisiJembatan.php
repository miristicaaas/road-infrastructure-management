<?php

declare(strict_types=1);

namespace App\Domain;

/** Nilai kondisi jembatan mengikuti nilai kondisi komponen tertinggi. */
final class KondisiJembatan
{
    private const STATUS_PER_KODE = ['Baik', 'Sedang', 'Sedang', 'Rusak Ringan', 'Rusak Berat/Runtuh', 'Runtuh'];

    public static function nilai(array $kodeKomponen): int
    {
        return max($kodeKomponen);
    }

    public static function status(array $kodeKomponen): string
    {
        return self::STATUS_PER_KODE[self::nilai($kodeKomponen)];
    }
}
