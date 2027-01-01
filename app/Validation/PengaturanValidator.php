<?php

declare(strict_types=1);

namespace App\Validation;

use App\HttpException;

final class PengaturanValidator
{
    /** @return array<string, string> */
    public static function validate(array $in): array
    {
        $err = [];

        $required = [
            'nama_instansi' => ['Nama instansi', 200],
            'unit_kerja' => ['Unit kerja / bidang', 100],
            'kota' => ['Kabupaten / kota', 100],
            'tagline' => ['Judul sistem', 200],
        ];
        $optional = [
            'alamat' => 300,
            'kontak' => 150,
            'footer_laporan' => 300,
        ];

        $out = [];
        foreach ($required as $field => [$label, $max]) {
            $val = trim((string) ($in[$field] ?? ''));
            if ($val === '') {
                $err[$field] = "{$label} wajib diisi.";
            } elseif (mb_strlen($val, 'UTF-8') > $max) {
                $err[$field] = "Maksimal {$max} karakter.";
            }
            $out[$field] = $val;
        }

        foreach ($optional as $field => $max) {
            $val = trim((string) ($in[$field] ?? ''));
            if (mb_strlen($val, 'UTF-8') > $max) {
                $err[$field] = "Maksimal {$max} karakter.";
            }
            $out[$field] = $val;
        }

        if ($err) {
            throw new HttpException(422, 'Pengaturan instansi tidak valid.', $err);
        }

        return $out;
    }
}
