<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Dokumen extends Model
{
    protected $table = 'dokumen';

    public const UPDATED_AT = null;

    protected $fillable = [
        'objek', 'ruas_id', 'jembatan_no', 'trotoar_tahun', 'trotoar_no', 'riwayat_id',
        'kategori', 'judul', 'nomor', 'tanggal', 'keterangan', 'url',
        'file_path', 'file_nama', 'file_tipe', 'file_ukuran',
    ];

    protected function casts(): array
    {
        return [
            'ruas_id' => 'integer',
            'trotoar_tahun' => 'integer',
            'trotoar_no' => 'integer',
            'riwayat_id' => 'integer',
            'file_ukuran' => 'integer',
        ];
    }
}
