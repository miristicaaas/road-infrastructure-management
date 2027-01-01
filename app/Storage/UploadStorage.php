<?php

declare(strict_types=1);

namespace App\Storage;

use App\HttpException;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Penyimpanan berkas unggahan di luar folder publik; hanya bisa dibuka lewat API setelah login. */
final class UploadStorage
{
    public const MAX_BYTES = 15 * 1048576;

    public const MAX_IMAGE_BYTES = 5 * 1048576;

    /** ekstensi => [tipe yang dikirim ke peramban, tipe hasil deteksi isi berkas yang diterima] */
    private const TYPES = [
        'pdf' => ['application/pdf', ['application/pdf']],
        'jpg' => ['image/jpeg', ['image/jpeg']],
        'jpeg' => ['image/jpeg', ['image/jpeg']],
        'png' => ['image/png', ['image/png']],
        'webp' => ['image/webp', ['image/webp']],
        'zip' => ['application/zip', ['application/zip']],
        'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['application/zip', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']],
        'xlsx' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ['application/zip', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']],
        'doc' => ['application/msword', ['application/msword', 'application/x-ole-storage', 'application/CDFV2']],
        'xls' => ['application/vnd.ms-excel', ['application/vnd.ms-excel', 'application/x-ole-storage', 'application/CDFV2']],
    ];

    private const INLINE = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];

    private const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp'];

    /** @return array{path: string, nama: string, tipe: string, ukuran: int} */
    public static function store(UploadedFile|array $file): array
    {
        if ($file instanceof UploadedFile) {
            if (! $file->isValid()) {
                throw new HttpException(422, 'Berkas gagal diunggah.', ['berkas' => 'Berkas gagal diunggah. Coba lagi.']);
            }
            $size = (int) ($file->getSize() ?? 0);
            $origName = (string) $file->getClientOriginalName();
            $tmpPath = (string) $file->getRealPath();
        } else {
            if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                throw new HttpException(422, 'Berkas gagal diunggah.', ['berkas' => 'Berkas gagal diunggah. Coba lagi.']);
            }
            $size = (int) ($file['size'] ?? 0);
            $origName = (string) ($file['name'] ?? '');
            $tmpPath = (string) ($file['tmp_name'] ?? '');
        }

        if ($size > self::MAX_BYTES) {
            throw new HttpException(422, 'Berkas terlalu besar.', ['berkas' => 'Ukuran berkas maksimal 15 MB. Gunakan tautan untuk berkas yang lebih besar.']);
        }

        $nama = (string) preg_replace('/[\x00-\x1F\x7F]/', '', basename($origName));
        $ext = strtolower(pathinfo($nama, PATHINFO_EXTENSION));
        $detected = (new \finfo(FILEINFO_MIME_TYPE))->file($tmpPath);
        if (! isset(self::TYPES[$ext]) || ! in_array($detected, self::TYPES[$ext][1], true)) {
            throw new HttpException(422, 'Jenis berkas tidak diizinkan.', [
                'berkas' => 'Jenis berkas tidak diizinkan. Gunakan PDF, Word, Excel, JPG, PNG, WebP, atau ZIP.',
            ]);
        }

        $dir = self::dir();
        if (! is_dir($dir) && ! mkdir($dir, 0750, true) && ! is_dir($dir)) {
            throw new \RuntimeException('Folder penyimpanan tidak dapat dibuat.');
        }

        $path = bin2hex(random_bytes(16)).'.'.$ext;
        if ($file instanceof UploadedFile) {
            $file->move($dir, $path);
        } elseif (! move_uploaded_file($tmpPath, "{$dir}/{$path}")) {
            throw new \RuntimeException('Berkas tidak dapat disimpan.');
        }

        return [
            'path' => $path,
            'nama' => mb_substr($nama, 0, 200),
            'tipe' => self::TYPES[$ext][0],
            'ukuran' => $size,
        ];
    }

    /**
     * Menyimpan foto dokumentasi (JPG, PNG, WebP) dengan validasi MIME isi berkas sebenarnya.
     *
     * @return array{path: string, nama: string, tipe: string, ukuran: int}
     */
    public static function storeImage(UploadedFile|array $file, string $field = 'foto', int $maxBytes = self::MAX_IMAGE_BYTES): array
    {
        if ($file instanceof UploadedFile) {
            if (! $file->isValid()) {
                throw new HttpException(422, 'Foto gagal diunggah.', [$field => 'Foto gagal diunggah. Coba lagi.']);
            }
            $size = (int) ($file->getSize() ?? 0);
            $origName = (string) $file->getClientOriginalName();
            $tmpPath = (string) $file->getRealPath();
        } else {
            if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                throw new HttpException(422, 'Foto gagal diunggah.', [$field => 'Foto gagal diunggah. Coba lagi.']);
            }
            $size = (int) ($file['size'] ?? 0);
            $origName = (string) ($file['name'] ?? '');
            $tmpPath = (string) ($file['tmp_name'] ?? '');
        }

        $maxMb = (int) max(1, round($maxBytes / 1048576));
        if ($size <= 0 || $size > $maxBytes) {
            throw new HttpException(422, 'Ukuran foto terlalu besar.', [
                $field => "Ukuran foto maksimal {$maxMb} MB.",
            ]);
        }

        $nama = (string) preg_replace('/[\x00-\x1F\x7F]/', '', basename($origName));
        $ext = strtolower(pathinfo($nama, PATHINFO_EXTENSION));
        $detected = (new \finfo(FILEINFO_MIME_TYPE))->file($tmpPath);
        if (! in_array($ext, self::IMAGE_EXTS, true) || ! in_array($detected, self::TYPES[$ext][1], true)) {
            throw new HttpException(422, 'Format foto tidak didukung.', [
                $field => 'Gunakan berkas gambar JPG, PNG, atau WebP yang valid.',
            ]);
        }

        $dir = self::dir();
        if (! is_dir($dir) && ! mkdir($dir, 0750, true) && ! is_dir($dir)) {
            throw new \RuntimeException('Folder penyimpanan tidak dapat dibuat.');
        }

        $path = bin2hex(random_bytes(16)).'.'.$ext;
        if ($file instanceof UploadedFile) {
            $file->move($dir, $path);
        } elseif (! move_uploaded_file($tmpPath, "{$dir}/{$path}")) {
            throw new \RuntimeException('Foto tidak dapat disimpan.');
        }

        return [
            'path' => $path,
            'nama' => mb_substr($nama, 0, 200),
            'tipe' => self::TYPES[$ext][0],
            'ukuran' => $size,
        ];
    }

    public static function delete(?string $path): void
    {
        if ($path !== null && self::isValidName($path)) {
            @unlink(self::dir().'/'.$path);
        }
    }

    public static function response(string $path, string $nama, bool $download): BinaryFileResponse
    {
        $full = self::dir().'/'.$path;
        if (! self::isValidName($path) || ! is_file($full)) {
            throw new HttpException(404, 'Berkas tidak ditemukan di server.');
        }
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $inline = ! $download && in_array($ext, self::INLINE, true);

        // Dialog "Buka" menampilkan PDF lewat iframe di halaman aplikasi sendiri; situs lain dan jenis berkas lain tetap ditolak.
        $bingkai = $inline && $ext === 'pdf';

        return response()->file($full, [
            'Content-Type' => self::TYPES[$ext][0],
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "sandbox; default-src 'none'".($bingkai ? "; frame-ancestors 'self'" : ''),
            'X-Frame-Options' => $bingkai ? 'SAMEORIGIN' : 'DENY',
            'Content-Disposition' => ($inline ? 'inline' : 'attachment')."; filename*=UTF-8''".rawurlencode($nama),
        ]);
    }

    private static function isValidName(string $path): bool
    {
        return (bool) preg_match('/^[a-f0-9]{32}\.[a-z]{3,4}$/', $path);
    }

    public static function dir(): string
    {
        return (string) config('sijalan.upload_dir', storage_path('app/uploads'));
    }
}
