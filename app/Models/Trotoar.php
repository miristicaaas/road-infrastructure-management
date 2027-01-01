<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Trotoar extends Model
{
    protected $table = 'trotoar';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = [
        'tahun', 'no', 'jalan', 'kecamatan', 'kegiatan', 'nilai', 'pelaksana', 'panjang_m', 'lebar', 'kondisi',
    ];

    protected function casts(): array
    {
        return [
            'tahun' => 'integer',
            'no' => 'integer',
            'nilai' => 'integer',
            'panjang_m' => 'float',
            'kondisi' => 'integer',
        ];
    }
}
