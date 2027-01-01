<?php

declare(strict_types=1);

namespace App\Validation;

use App\Domain\KategoriDokumen;
use App\HttpException;

final class DokumenValidator
{
    /** @return array data bersih; melempar HttpException 422 bila tidak valid */
    public static function validate(array $in): array
    {
        $err = [];

        $objek = (string) ($in['objek'] ?? '');
        if (! in_array($objek, ['ruas', 'jbt', 'trotoar'], true)) {
            $err['objek'] = 'Jenis objek harus ruas, jbt, atau trotoar.';
        }

        $ref = trim((string) ($in['ref'] ?? ''));
        if ($ref === '') {
            $err['ref'] = 'Pilih ruas, jembatan, atau trotoar terlebih dahulu.';
        }

        $kategori = trim((string) preg_replace('/[\s\p{Cc}]+/u', ' ', (string) ($in['kategori'] ?? '')));
        if ($kategori === '') {
            $err['kategori'] = 'Pilih kategori dokumen atau isi nama kategori baru.';
        } elseif (mb_strlen($kategori) > KategoriDokumen::MAKS_KARAKTER) {
            $err['kategori'] = 'Nama kategori maksimal '.KategoriDokumen::MAKS_KARAKTER.' karakter.';
        }

        $judul = trim((string) ($in['judul'] ?? ''));
        if ($judul === '') {
            $err['judul'] = 'Judul dokumen wajib diisi.';
        }

        $riwayat = $in['riwayat_id'] ?? null;
        if ($riwayat === null || $riwayat === '' || $riwayat === '-') {
            $riwayat = null;
        } elseif (($riwayat = filter_var($riwayat, FILTER_VALIDATE_INT)) === false) {
            $err['riwayat_id'] = 'Data kegiatan tidak valid.';
        }

        $tanggal = trim((string) ($in['tanggal'] ?? ''));
        if ($tanggal !== '' && ! (\DateTime::createFromFormat('!Y-m-d', $tanggal)?->format('Y-m-d') === $tanggal)) {
            $err['tanggal'] = 'Tanggal tidak valid.';
        }

        $url = trim((string) ($in['url'] ?? ''));
        if ($url !== '' && ! preg_match('#^https?://\S+$#i', $url)) {
            $err['url'] = 'Tautan harus diawali http:// atau https://.';
        }

        $teks = [];
        foreach ([
            'judul' => [$judul, 200],
            'nomor' => [trim((string) ($in['nomor'] ?? '')), 100],
            'keterangan' => [trim((string) ($in['keterangan'] ?? '')), 500],
            'url' => [$url, 500],
        ] as $field => [$value, $max]) {
            $teks[$field] = $value;
            if (mb_strlen($value) > $max) {
                $err[$field] = "Maksimal $max karakter.";
            }
        }

        if ($err) {
            throw new HttpException(422, 'Data tidak valid.', $err);
        }

        return [
            'objek' => $objek,
            'ref' => $ref,
            'riwayat_id' => $riwayat,
            'kategori' => $kategori,
            'tanggal' => $tanggal === '' ? null : $tanggal,
        ] + $teks;
    }
}
