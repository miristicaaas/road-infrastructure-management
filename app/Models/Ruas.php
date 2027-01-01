<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Ruas extends Model
{
    protected $table = 'ruas';

    public $incrementing = false;

    public const CREATED_AT = null;

    protected $fillable = [
        'id', 'nama', 'kecamatan', 'akses', 'panjang_km', 'lebar_m',
        'perkerasan_km', 'kondisi_km', 'lhr', 'keterangan', 'maps_url', 'lat', 'lng',
    ];

    protected function casts(): array
    {
        return [
            'id' => 'integer',
            'panjang_km' => 'float',
            'lebar_m' => 'float',
            'perkerasan_km' => 'array',
            'kondisi_km' => 'array',
            'lat' => 'float',
            'lng' => 'float',
        ];
    }
}
