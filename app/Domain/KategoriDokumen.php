<?php

declare(strict_types=1);

namespace App\Domain;

final class KategoriDokumen
{
    /** Kategori bawaan; pengguna boleh menambah kategori lain saat menyimpan dokumen. */
    public const DAFTAR = [
        'Kontrak', 'Addendum Kontrak', 'SPK / Surat Perintah Kerja', 'Berita Acara (PHO / FHO)',
        'Gambar / As-built Drawing', 'Laporan Pekerjaan', 'Foto Dokumentasi', self::LAINNYA,
    ];

    public const LAINNYA = 'Lainnya';

    /** Sesuai panjang kolom dokumen.kategori. */
    public const MAKS_KARAKTER = 60;

    /**
     * Kategori bawaan ditambah kategori buatan pengguna (urut abjad); "Lainnya" selalu terakhir.
     *
     * @param  list<string>  $terpakai
     * @return list<string>
     */
    public static function gabung(array $terpakai): array
    {
        $tambahan = [];
        foreach ($terpakai as $kategori) {
            if ($kategori !== '' && self::cocok($kategori, self::DAFTAR) === null && self::cocok($kategori, $tambahan) === null) {
                $tambahan[] = $kategori;
            }
        }
        usort($tambahan, static fn (string $a, string $b): int => strcmp(mb_strtolower($a), mb_strtolower($b)));

        return [...array_slice(self::DAFTAR, 0, -1), ...$tambahan, self::LAINNYA];
    }

    /**
     * Penulisan yang sudah ada untuk kategori yang sama tanpa membedakan huruf besar/kecil.
     *
     * @param  list<string>  $daftar
     */
    public static function cocok(string $kategori, array $daftar): ?string
    {
        foreach ($daftar as $ada) {
            if (mb_strtolower($ada) === mb_strtolower($kategori)) {
                return $ada;
            }
        }

        return null;
    }
}
