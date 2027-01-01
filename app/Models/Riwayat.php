<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Riwayat extends Model
{
    protected $table = 'riwayat';

    public const UPDATED_AT = null;

    protected $fillable = [
        'objek', 'ruas_id', 'jembatan_no', 'trotoar_tahun', 'trotoar_no', 'tahun', 'jenis',
        'panjang_km', 'lokasi', 'uraian', 'sumber_dana', 'nilai', 'kontraktor',
        'kondisi_sebelum', 'kondisi_sesudah', 'mode_foto',
    ];

    protected function casts(): array
    {
        return [
            'ruas_id' => 'integer',
            'trotoar_tahun' => 'integer',
            'trotoar_no' => 'integer',
            'tahun' => 'integer',
            'panjang_km' => 'float',
            'nilai' => 'integer',
            'kondisi_sebelum' => 'integer',
            'kondisi_sesudah' => 'integer',
        ];
    }
}
