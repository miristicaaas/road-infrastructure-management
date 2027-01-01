<?php

declare(strict_types=1);

namespace App\Support;

/** Kode sekali pakai berbasis waktu (RFC 6238, SHA-1, 6 digit, 30 detik) untuk aplikasi autentikator. */
final class Totp
{
    private const ALFABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    private const PERIODE = 30;

    /** Kunci acak 160 bit dalam Base32. */
    public static function buatRahasia(): string
    {
        $bit = '';
        foreach (str_split(random_bytes(20)) as $byte) {
            $bit .= str_pad(decbin(ord($byte)), 8, '0', STR_PAD_LEFT);
        }

        return implode('', array_map(static fn (string $b): string => self::ALFABET[bindec($b)], str_split($bit, 5)));
    }

    public static function kode(string $rahasia, int $langkah): string
    {
        $hash = hash_hmac('sha1', pack('J', $langkah), self::dekode($rahasia), true);
        $geser = ord($hash[19]) & 0x0F;
        $angka = unpack('N', substr($hash, $geser, 4))[1] & 0x7FFFFFFF;

        return str_pad((string) ($angka % 1_000_000), 6, '0', STR_PAD_LEFT);
    }

    /**
     * Mencocokkan kode dengan toleransi satu langkah (30 detik) ke depan dan belakang.
     *
     * @param  ?int  $terakhir  langkah terakhir yang sudah dipakai; kode pada atau sebelum langkah itu ditolak
     * @return ?int langkah yang cocok, atau null bila kode salah
     */
    public static function cocokkan(string $rahasia, string $kode, ?int $terakhir = null, ?int $waktu = null): ?int
    {
        if (preg_match('/^\d{6}$/', $kode) !== 1) {
            return null;
        }
        $sekarang = intdiv($waktu ?? time(), self::PERIODE);
        $cocok = null;
        foreach ([$sekarang - 1, $sekarang, $sekarang + 1] as $langkah) {
            if (hash_equals(self::kode($rahasia, $langkah), $kode) && ($terakhir === null || $langkah > $terakhir)) {
                $cocok = $langkah;
            }
        }

        return $cocok;
    }

    /** Alamat yang dibaca aplikasi autentikator dari kode QR. */
    public static function uri(string $rahasia, string $akun, string $penerbit): string
    {
        return 'otpauth://totp/'.rawurlencode($penerbit).':'.rawurlencode($akun)
            .'?secret='.$rahasia.'&issuer='.rawurlencode($penerbit);
    }

    private static function dekode(string $base32): string
    {
        $bit = '';
        foreach (str_split(strtoupper($base32)) as $huruf) {
            $nilai = strpos(self::ALFABET, $huruf);
            if ($nilai !== false) {
                $bit .= str_pad(decbin($nilai), 5, '0', STR_PAD_LEFT);
            }
        }
        $hasil = '';
        foreach (str_split($bit, 8) as $byte) {
            if (strlen($byte) === 8) {
                $hasil .= chr((int) bindec($byte));
            }
        }

        return $hasil;
    }
}
