<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;

final class PengaturanRepository
{
    public const DEFAULTS = [
        'nama_instansi' => 'Dinas Pekerjaan Umum dan Penataan Ruang Kota Contoh',
        'unit_kerja' => 'BINA MARGA',
        'kota' => 'Kota Contoh',
        'tagline' => 'Sistem Infrastruktur Jalan',
        'alamat' => '',
        'kontak' => '',
        'footer_laporan' => 'Dinas Pekerjaan Umum dan Penataan Ruang Kota Contoh — Bina Marga',
        'punya_logo' => false,
        'updated_at' => null,
    ];

    public function get(): array
    {
        try {
            $row = Database::pdo()->query(
                'SELECT nama_instansi, unit_kerja, kota, tagline, alamat, kontak, footer_laporan, logo_path, updated_at
                 FROM pengaturan_instansi WHERE id = 1'
            )->fetch();
            if (! $row) {
                return self::DEFAULTS;
            }

            return self::rapikanIdentitas([
                'nama_instansi' => $row['nama_instansi'],
                'unit_kerja' => $row['unit_kerja'],
                'kota' => $row['kota'],
                'tagline' => $row['tagline'],
                'alamat' => $row['alamat'],
                'kontak' => $row['kontak'],
                'footer_laporan' => $row['footer_laporan'],
                'punya_logo' => ! empty($row['logo_path']),
                'updated_at' => $row['updated_at'],
            ]);
        } catch (\Throwable) {
            return self::DEFAULTS;
        }
    }

    /**
     * Susunan resmi: nama dinas sebagai identitas utama, lalu unit kerja tanpa kata "Bidang".
     * Isian yang tertukar (nama dinas di kolom unit kerja, unit kerja di kolom kota) dikembalikan
     * ke tempatnya supaya nama dinas tidak tampil dua kali di menu, login, dan kop laporan.
     *
     * @param  array<string, mixed>  $d
     * @return array<string, mixed>
     */
    public static function rapikanIdentitas(array $d): array
    {
        $tanpaBidang = static fn (string $v): string => (string) preg_replace('/^bidang\s+/iu', '', trim($v));
        $polaKota = '/\b(?:Kota|Kabupaten)\s+.+$/iu';

        $d['unit_kerja'] = $tanpaBidang((string) $d['unit_kerja']);
        if ($d['unit_kerja'] !== '' && mb_stripos((string) $d['nama_instansi'], $d['unit_kerja']) === 0) {
            $kotaTerisiBenar = preg_match($polaKota, (string) $d['kota']) === 1 || trim((string) $d['kota']) === '';
            $d['unit_kerja'] = $kotaTerisiBenar ? self::DEFAULTS['unit_kerja'] : $tanpaBidang((string) $d['kota']);
            if (! $kotaTerisiBenar) {
                $d['kota'] = preg_match($polaKota, (string) $d['nama_instansi'], $m) === 1 ? $m[0] : self::DEFAULTS['kota'];
            }
        }
        $d['footer_laporan'] = (string) preg_replace('/([—–-]\s*)Bidang\s+/iu', '$1', (string) $d['footer_laporan']);

        return $d;
    }

    public function logoPath(): ?string
    {
        try {
            $val = Database::pdo()->query('SELECT logo_path FROM pengaturan_instansi WHERE id = 1')->fetchColumn();

            return $val ?: null;
        } catch (\Throwable) {
            return null;
        }
    }

    public function save(array $d, int $userId): void
    {
        Database::pdo()->prepare(
            'INSERT INTO pengaturan_instansi (id, nama_instansi, unit_kerja, kota, tagline, alamat, kontak, footer_laporan, updated_by)
             VALUES (1, :nama_instansi, :unit_kerja, :kota, :tagline, :alamat, :kontak, :footer_laporan, :updated_by)
             ON DUPLICATE KEY UPDATE
               nama_instansi = VALUES(nama_instansi),
               unit_kerja = VALUES(unit_kerja),
               kota = VALUES(kota),
               tagline = VALUES(tagline),
               alamat = VALUES(alamat),
               kontak = VALUES(kontak),
               footer_laporan = VALUES(footer_laporan),
               updated_by = VALUES(updated_by)'
        )->execute([
            ':nama_instansi' => $d['nama_instansi'],
            ':unit_kerja' => $d['unit_kerja'],
            ':kota' => $d['kota'],
            ':tagline' => $d['tagline'],
            ':alamat' => $d['alamat'],
            ':kontak' => $d['kontak'],
            ':footer_laporan' => $d['footer_laporan'],
            ':updated_by' => $userId,
        ]);
    }

    public function updateLogo(?string $path, int $userId): void
    {
        Database::pdo()->prepare(
            'UPDATE pengaturan_instansi SET logo_path = ?, updated_by = ? WHERE id = 1'
        )->execute([$path, $userId]);
    }
}
