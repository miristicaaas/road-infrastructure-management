<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class PengaturanInstansi extends Model
{
    protected $table = 'pengaturan_instansi';

    public $incrementing = false;

    public const CREATED_AT = null;

    protected $fillable = [
        'id', 'nama_instansi', 'unit_kerja', 'kota', 'tagline',
        'alamat', 'kontak', 'footer_laporan', 'logo_path', 'updated_by',
    ];
}
