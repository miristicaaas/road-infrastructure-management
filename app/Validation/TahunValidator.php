<?php

declare(strict_types=1);

namespace App\Validation;

use App\HttpException;

final class TahunValidator
{
    public const MIN_YEAR = 2000;

    public const MAX_YEAR = 2100;

    public const PURGE_MODULES = ['ruas', 'jembatan', 'trotoar', 'riwayat'];

    /**
     * Memvalidasi angka tahun (2000–2100) dan, bila daftar tahun terdaftar
     * diberikan, memastikan tahun tersebut sudah ada di Kelola Tahun Inventaris.
     *
     * @param  ?list<int>  $allowedYears
     */
    public static function validateYear(mixed $value, ?array $allowedYears = null, string $field = 'tahun'): int
    {
        $year = filter_var($value, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => self::MIN_YEAR, 'max_range' => self::MAX_YEAR],
        ]);
        if ($year === false) {
            throw new HttpException(422, 'Data tidak valid.', [
                $field => 'Tahun data harus bilangan bulat '.self::MIN_YEAR.' sampai '.self::MAX_YEAR.'.',
            ]);
        }
        if ($allowedYears !== null && ! in_array($year, $allowedYears, true)) {
            throw new HttpException(422, 'Data tidak valid.', [
                $field => "Tahun {$year} belum terdaftar pada Kelola Tahun Inventaris.",
            ]);
        }

        return $year;
    }

    /**
     * @return array{
     *   tahun: int,
     *   keterangan: string,
     *   copy_from: ?int,
     *   copy_ruas: bool,
     *   copy_jembatan: bool
     * }
     */
    public static function validateCreate(array $in): array
    {
        $err = [];

        $tahun = filter_var($in['tahun'] ?? null, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => self::MIN_YEAR, 'max_range' => self::MAX_YEAR],
        ]);
        if ($tahun === false) {
            $err['tahun'] = 'Tahun inventaris harus bilangan bulat '.self::MIN_YEAR.' sampai '.self::MAX_YEAR.'.';
        }

        $keterangan = Rules::maxLength(trim((string) ($in['keterangan'] ?? '')), 200, 'keterangan', $err);

        $copyFrom = null;
        if (($in['copy_from'] ?? '') !== '' && ($in['copy_from'] ?? null) !== null) {
            $parsedFrom = filter_var($in['copy_from'], FILTER_VALIDATE_INT, [
                'options' => ['min_range' => self::MIN_YEAR, 'max_range' => self::MAX_YEAR],
            ]);
            if ($parsedFrom === false) {
                $err['copy_from'] = 'Tahun sumber salinan tidak valid.';
            } elseif ($tahun !== false && $parsedFrom === $tahun) {
                $err['copy_from'] = 'Tahun sumber salinan tidak boleh sama dengan tahun baru.';
            } else {
                $copyFrom = $parsedFrom;
            }
        }

        $copyRuas = UserValidator::parseBool($in['copy_ruas'] ?? false) ?? false;
        $copyJembatan = UserValidator::parseBool($in['copy_jembatan'] ?? false) ?? false;
        $confirmCopy = UserValidator::parseBool($in['confirm_copy'] ?? false) ?? false;

        if ($copyFrom !== null && ! $copyRuas && ! $copyJembatan) {
            $err['copy_from'] = 'Pilih minimal satu jenis data (ruas atau jembatan) yang akan disalin.';
        }
        if ($copyFrom !== null && ($copyRuas || $copyJembatan) && ! $confirmCopy) {
            $err['confirm_copy'] = 'Konfirmasi wajib dicentang untuk menyalin data dari tahun sebelumnya.';
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'tahun' => (int) $tahun,
            'keterangan' => $keterangan,
            'copy_from' => $copyFrom,
            'copy_ruas' => $copyFrom !== null && $copyRuas,
            'copy_jembatan' => $copyFrom !== null && $copyJembatan,
        ];
    }

    /** Memvalidasi payload kunci / buka kunci tahun inventaris. */
    public static function validateLock(array $in): bool
    {
        $val = UserValidator::parseBool($in['terkunci'] ?? null);
        if ($val === null) {
            throw new HttpException(422, 'Data tidak valid.', [
                'terkunci' => 'Status kunci (terkunci) harus berupa true atau false.',
            ]);
        }

        return $val;
    }

    /**
     * Memvalidasi payload penghapusan massal data dalam 1 tahun inventaris.
     *
     * @return array{modules: list<string>, hapus_tahun: bool, hapus_dokumen_terkait: bool}
     */
    public static function validatePurge(int $year, array $in): array
    {
        $err = [];

        $confirm = filter_var($in['confirm_tahun'] ?? null, FILTER_VALIDATE_INT);
        if ($confirm === false || (int) $confirm !== $year) {
            $err['confirm_tahun'] = "Ketik angka tahun {$year} dengan benar untuk mengonfirmasi penghapusan.";
        }

        $hapusTahun = UserValidator::parseBool($in['hapus_tahun'] ?? false);
        if ($hapusTahun === null) {
            $err['hapus_tahun'] = 'Nilai opsi hapus tahun tidak valid.';
            $hapusTahun = false;
        }

        $hapusDok = UserValidator::parseBool($in['hapus_dokumen_terkait'] ?? false);
        if ($hapusDok === null) {
            $err['hapus_dokumen_terkait'] = 'Nilai opsi hapus dokumen terkait tidak valid.';
            $hapusDok = false;
        }

        if (! array_key_exists('modules', $in)) {
            $modules = self::PURGE_MODULES;
        } elseif (! is_array($in['modules'])) {
            $err['modules'] = 'Daftar modul yang akan dihapus tidak valid.';
            $modules = [];
        } else {
            $modules = [];
            foreach ($in['modules'] as $m) {
                $name = strtolower(trim((string) $m));
                if (! in_array($name, self::PURGE_MODULES, true)) {
                    $err['modules'] = 'Modul tidak dikenal. Gunakan ruas, jembatan, trotoar, atau riwayat.';
                    break;
                }
                if (! in_array($name, $modules, true)) {
                    $modules[] = $name;
                }
            }
        }

        if (! $modules && ! $hapusTahun && ! isset($err['modules'])) {
            $err['modules'] = 'Pilih minimal satu jenis data yang akan dihapus.';
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'modules' => $modules,
            'hapus_tahun' => $hapusTahun,
            'hapus_dokumen_terkait' => $hapusDok,
        ];
    }
}
