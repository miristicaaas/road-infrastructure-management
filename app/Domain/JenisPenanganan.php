<?php

declare(strict_types=1);

namespace App\Domain;

final class JenisPenanganan
{
    /** Jumlah pilihan kondisi: ruas 4 (kode 0-3), jembatan 6 (kode 0-5), trotoar 4 (kode 0-3). */
    public const JUMLAH_KONDISI = ['ruas' => 4, 'jbt' => 6, 'trotoar' => 4];
}
