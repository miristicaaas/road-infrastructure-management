<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Http;
use App\HttpException;
use App\Repository\PengaturanRepository;
use App\Storage\UploadStorage;
use App\Validation\PengaturanValidator;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

final class PengaturanController extends Controller
{
    public function __construct(private PengaturanRepository $repo = new PengaturanRepository) {}

    /** GET /api/pengaturan — publik (dipakai juga di halaman login dan header cetak). */
    public function show(): array
    {
        return ['data' => $this->repo->get()];
    }

    /** PUT /api/pengaturan — khusus Super Admin. */
    public function update(): array
    {
        $actor = Auth::require('Super Admin');
        $before = $this->repo->get();
        $clean = PengaturanValidator::validate(Http::body());
        $this->repo->save($clean, (int) $actor['id']);
        $after = $this->repo->get();
        AuditLog::record('ubah', 'pengaturan', 'instansi', $before, $after);

        return ['data' => $after];
    }

    /** POST /api/pengaturan/logo — khusus Super Admin. */
    public function uploadLogo(): array
    {
        $actor = Auth::require('Super Admin');
        $file = request()->file('logo');
        if (! $file) {
            throw new HttpException(422, 'Berkas logo wajib dipilih.', ['logo' => 'Pilih berkas gambar PNG atau JPG (maks. 2 MB).']);
        }
        if ((int) ($file->getSize() ?? 0) > 2 * 1048576) {
            throw new HttpException(422, 'Ukuran logo maksimal 2 MB.', ['logo' => 'Ukuran logo maksimal 2 MB.']);
        }
        $ext = strtolower($file->getClientOriginalExtension());
        if (! in_array($ext, ['png', 'jpg', 'jpeg'], true)) {
            throw new HttpException(422, 'Format logo harus PNG atau JPG.', ['logo' => 'Gunakan berkas PNG atau JPG.']);
        }

        $oldPath = $this->repo->logoPath();
        $stored = UploadStorage::store($file);
        try {
            $this->repo->updateLogo($stored['path'], (int) $actor['id']);
        } catch (\Throwable $e) {
            UploadStorage::delete($stored['path']);
            throw $e;
        }
        UploadStorage::delete($oldPath);
        $after = $this->repo->get();
        AuditLog::record('ubah', 'pengaturan', 'logo', ['logo_path' => $oldPath], ['logo_path' => $stored['path']]);

        return ['data' => $after];
    }

    /** GET /api/pengaturan/logo — menyajikan logo kustom atau bawaan secara aman. */
    public function logo(): BinaryFileResponse
    {
        $path = $this->repo->logoPath();
        if ($path !== null) {
            try {
                return UploadStorage::response($path, 'logo.'.pathinfo($path, PATHINFO_EXTENSION), false);
            } catch (HttpException) {
                // Jatuhkan kembali ke logo bawaan jika berkas fisik tidak ditemukan.
            }
        }
        $defaultLogo = public_path('assets/logo.png');
        if (! is_file($defaultLogo)) {
            throw new HttpException(404, 'Logo tidak ditemukan.');
        }

        return response()->file($defaultLogo, [
            'Content-Type' => 'image/png',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }
}
