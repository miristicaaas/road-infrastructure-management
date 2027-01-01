<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use App\HttpException;
use App\Support\Totp;
use Illuminate\Support\Facades\Crypt;

/** Verifikasi dua langkah (2FA) per pengguna. Kunci dienkripsi dan kode pemulihan disimpan sebagai hash. */
final class DuaLangkahRepository
{
    public const JUMLAH_PEMULIHAN = 8;

    /** @return array{aktif: bool, aktif_pada: ?string, sisa_pemulihan: int} */
    public function status(int $userId): array
    {
        $row = $this->baca($userId);

        return [
            'aktif' => $row['totp_aktif_pada'] !== null,
            'aktif_pada' => $row['totp_aktif_pada'],
            'sisa_pemulihan' => count(self::daftarHash($row)),
        ];
    }

    public function aktif(int $userId): bool
    {
        return $this->status($userId)['aktif'];
    }

    /** Membuat kunci baru yang belum aktif sampai dikonfirmasi dengan kode pertama. */
    public function siapkan(int $userId): string
    {
        $rahasia = Totp::buatRahasia();
        $st = Database::pdo()->prepare(
            'UPDATE users SET totp_rahasia = ?, totp_langkah = NULL, totp_pemulihan = NULL
             WHERE id = ? AND totp_aktif_pada IS NULL'
        );
        $st->execute([Crypt::encryptString($rahasia), $userId]);
        if ($st->rowCount() === 0) {
            throw new HttpException(409, 'Verifikasi dua langkah sudah aktif.');
        }

        return $rahasia;
    }

    /** @return list<string> kode pemulihan; hanya ditampilkan sekali */
    public function aktifkan(int $userId, string $kode): array
    {
        return $this->transaksi($userId, static function (array $row) use ($userId, $kode): array {
            if ($row['totp_aktif_pada'] !== null) {
                throw new HttpException(409, 'Verifikasi dua langkah sudah aktif.');
            }
            if (empty($row['totp_rahasia'])) {
                throw new HttpException(409, 'Siapkan kunci verifikasi terlebih dahulu.');
            }
            $langkah = Totp::cocokkan(Crypt::decryptString($row['totp_rahasia']), $kode);
            if ($langkah === null) {
                throw new HttpException(422, 'Kode verifikasi salah.', ['kode' => 'Kode verifikasi salah. Pastikan jam ponsel Anda tepat.']);
            }

            $pemulihan = [];
            for ($i = 0; $i < self::JUMLAH_PEMULIHAN; $i++) {
                $acak = bin2hex(random_bytes(6));
                $pemulihan[] = substr($acak, 0, 6).'-'.substr($acak, 6);
            }
            Database::pdo()->prepare(
                'UPDATE users SET totp_aktif_pada = CURRENT_TIMESTAMP, totp_langkah = ?, totp_pemulihan = ? WHERE id = ?'
            )->execute([$langkah, json_encode(array_map(self::hash(...), $pemulihan)), $userId]);

            return $pemulihan;
        });
    }

    /** Memeriksa kode autentikator atau kode pemulihan. Tiap kode hanya berlaku sekali. */
    public function verifikasi(int $userId, string $kode): bool
    {
        $kode = strtolower((string) preg_replace('/\s+/', '', $kode));

        return $this->transaksi($userId, static function (array $row) use ($userId, $kode): bool {
            if ($row['totp_aktif_pada'] === null || empty($row['totp_rahasia'])) {
                return false;
            }
            $terakhir = $row['totp_langkah'] === null ? null : (int) $row['totp_langkah'];
            $langkah = Totp::cocokkan(Crypt::decryptString($row['totp_rahasia']), $kode, $terakhir);
            if ($langkah !== null) {
                Database::pdo()->prepare('UPDATE users SET totp_langkah = ? WHERE id = ?')->execute([$langkah, $userId]);

                return true;
            }

            $tersimpan = self::daftarHash($row);
            $sisa = array_values(array_filter($tersimpan, static fn (string $h): bool => ! hash_equals($h, self::hash($kode))));
            if (count($sisa) === count($tersimpan)) {
                return false;
            }
            Database::pdo()->prepare('UPDATE users SET totp_pemulihan = ? WHERE id = ?')->execute([json_encode($sisa), $userId]);

            return true;
        });
    }

    public function matikan(int $userId): void
    {
        Database::pdo()->prepare(
            'UPDATE users SET totp_rahasia = NULL, totp_aktif_pada = NULL, totp_langkah = NULL, totp_pemulihan = NULL WHERE id = ?'
        )->execute([$userId]);
    }

    public function kataSandiCocok(int $userId, string $kataSandi): bool
    {
        $st = Database::pdo()->prepare('SELECT password_hash FROM users WHERE id = ? AND is_active = 1');
        $st->execute([$userId]);
        $hash = $st->fetchColumn();

        return is_string($hash) && password_verify($kataSandi, $hash);
    }

    private function transaksi(int $userId, callable $kerja): mixed
    {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $hasil = $kerja($this->baca($userId, true));
            $pdo->commit();

            return $hasil;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    private function baca(int $userId, bool $kunci = false): array
    {
        $pdo = Database::pdo();
        $akhiran = $kunci && $pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '';
        $st = $pdo->prepare('SELECT totp_rahasia, totp_aktif_pada, totp_langkah, totp_pemulihan FROM users WHERE id = ?'.$akhiran);
        $st->execute([$userId]);

        return $st->fetch() ?: throw new HttpException(404, 'Pengguna tidak ditemukan.');
    }

    /** @return list<string> */
    private static function daftarHash(array $row): array
    {
        return array_values((array) json_decode((string) ($row['totp_pemulihan'] ?? ''), true));
    }

    private static function hash(string $kode): string
    {
        return hash_hmac('sha256', str_replace('-', '', $kode), (string) config('app.key'));
    }
}
