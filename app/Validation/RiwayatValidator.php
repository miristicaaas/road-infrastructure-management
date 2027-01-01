<?php

declare(strict_types=1);

namespace App\Validation;

use App\Domain\JenisPenanganan;
use App\HttpException;

final class RiwayatValidator
{
    private const BATAS_TEKS = ['lokasi' => 200, 'uraian' => 500, 'sumber_dana' => 100, 'kontraktor' => 150];

    public const MODE_FOTO = ['sebelum_sesudah', 'lampiran'];

    public const KATEGORI_FOTO = ['sebelum', 'sesudah', 'lampiran'];

    private const BATAS_KETERANGAN_FOTO = 200;

    /** Pilihan dokumentasi kegiatan: foto sebelum & sesudah, atau lampiran foto saja. */
    public static function modeFoto(array $in, string $default = 'sebelum_sesudah'): string
    {
        $mode = $in['mode_foto'] ?? $default;
        if (! in_array($mode, self::MODE_FOTO, true)) {
            throw new HttpException(422, 'Data tidak valid.', ['mode_foto' => 'Pilihan dokumentasi foto tidak dikenali.']);
        }

        return $mode;
    }

    /** @return array{kategori: string, keterangan: string} */
    public static function foto(array $in, string $modeFoto): array
    {
        $kategori = $modeFoto === 'lampiran' ? 'lampiran' : ($in['kategori'] ?? 'lampiran');
        if (! in_array($kategori, self::KATEGORI_FOTO, true)) {
            throw new HttpException(422, 'Data tidak valid.', ['foto' => 'Kategori foto harus sebelum, sesudah, atau lampiran.']);
        }
        $keterangan = is_scalar($in['keterangan'] ?? '') ? trim((string) ($in['keterangan'] ?? '')) : '';
        if (mb_strlen($keterangan) > self::BATAS_KETERANGAN_FOTO) {
            throw new HttpException(422, 'Data tidak valid.', ['foto' => 'Keterangan foto maksimal '.self::BATAS_KETERANGAN_FOTO.' karakter.']);
        }

        return ['kategori' => $kategori, 'keterangan' => $keterangan];
    }

    /** @return list<array{id: int, kategori: string, keterangan: string}> perubahan pada foto yang sudah tersimpan */
    public static function ubahFoto(array $in, string $modeFoto): array
    {
        $out = [];
        foreach (is_array($in['foto'] ?? null) ? $in['foto'] : [] as $foto) {
            if (is_array($foto) && (int) ($foto['id'] ?? 0) > 0) {
                $out[] = ['id' => (int) $foto['id']] + self::foto($foto, $modeFoto);
            }
        }

        return $out;
    }

    /** @return array data bersih; melempar HttpException 422 bila tidak valid */
    public static function validate(array $in): array
    {
        $err = [];

        $objek = (string) ($in['objek'] ?? '');
        if (! in_array($objek, ['ruas', 'jbt', 'trotoar'], true)) {
            throw new HttpException(422, 'Data tidak valid.', ['objek' => 'Jenis objek harus ruas, jbt, atau trotoar.']);
        }

        $ref = trim((string) ($in['ref'] ?? ''));
        if ($ref === '') {
            $err['ref'] = 'Pilih objek yang ditangani terlebih dahulu.';
        }

        $tahun = filter_var($in['tahun'] ?? null, FILTER_VALIDATE_INT);
        if ($tahun === false || $tahun < 2000 || $tahun > 2100) {
            $err['tahun'] = 'Tahun tidak valid.';
        }

        $jenis = Rules::maxLength(trim((string) ($in['jenis'] ?? '')), 60, 'jenis', $err);
        if ($jenis === '') {
            $err['jenis'] = 'Jenis penanganan wajib diisi.';
        }

        $panjang = $objek === 'ruas' ? Rules::number($in['panjang'] ?? null) : 0.0;
        if ($panjang === null || $panjang < 0) {
            $err['panjang'] = 'Panjang ditangani harus angka nol atau lebih.';
        }

        $rawNilai = $in['nilai'] ?? 0;
        $nilai = Rules::number($rawNilai === '' ? 0 : $rawNilai);
        if ($nilai === null || $nilai < 0) {
            $err['nilai'] = 'Nilai pekerjaan harus nol atau lebih.';
        }

        $teks = [];
        foreach (self::BATAS_TEKS as $field => $max) {
            $teks[$field] = trim((string) ($in[$field] ?? ''));
            if (mb_strlen($teks[$field]) > $max) {
                $err[$field] = "Maksimal $max karakter.";
            }
        }

        $maxKondisi = JenisPenanganan::JUMLAH_KONDISI[$objek] ?? 0;
        $kondisi = [];
        foreach (['kondisi_sebelum', 'kondisi_sesudah'] as $field) {
            $v = $in[$field] ?? null;
            if ($v === null || $v === '') {
                $kondisi[$field] = null;

                continue;
            }
            $v = filter_var($v, FILTER_VALIDATE_INT);
            if ($v === false || $v < 0 || $v >= $maxKondisi) {
                $err[$field] = 'Kondisi tidak valid.';

                continue;
            }
            $kondisi[$field] = $v;
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return ['objek' => $objek, 'ref' => $ref, 'tahun' => $tahun, 'jenis' => $jenis,
            'panjang' => $panjang, 'nilai' => (int) round($nilai)] + $teks + $kondisi;
    }
}
