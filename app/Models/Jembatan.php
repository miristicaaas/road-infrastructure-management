<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Jembatan extends Model
{
    protected $table = 'jembatan';

    protected $primaryKey = 'no';

    protected $keyType = 'string';

    public $incrementing = false;

    public const CREATED_AT = null;

    protected $fillable = [
        'no', 'nama', 'ruas_id', 'kecamatan', 'panjang_m', 'lebar_m', 'bentang',
        'tipe', 'kondisi', 'tipe_struktur', 'sta', 'maps_url', 'lat', 'lng',
    ];

    protected function casts(): array
    {
        return [
            'ruas_id' => 'integer',
            'panjang_m' => 'float',
            'lebar_m' => 'float',
            'bentang' => 'integer',
            'tipe' => 'array',
            'kondisi' => 'array',
            'lat' => 'float',
            'lng' => 'float',
        ];
    }
}
