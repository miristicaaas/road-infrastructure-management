<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class TahunInventaris extends Model
{
    protected $table = 'tahun_inventaris';

    protected $primaryKey = 'tahun';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = [
        'tahun',
        'keterangan',
        'terkunci',
        'dikunci_pada',
        'dikunci_oleh',
        'created_by',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'tahun' => 'integer',
            'terkunci' => 'boolean',
            'dikunci_pada' => 'datetime',
            'created_at' => 'datetime',
        ];
    }
}
