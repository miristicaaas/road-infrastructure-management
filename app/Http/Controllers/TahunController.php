<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Http;
use App\HttpException;
use App\Repository\TahunRepository;
use App\Storage\UploadStorage;
use App\Validation\TahunValidator;

final class TahunController extends Controller
{
    public function __construct(private TahunRepository $repo = new TahunRepository) {}

    public function index(): array
    {
        Auth::require();
        $years = $this->repo->listYears();

        return [
            'data' => $this->repo->allWithStats(),
            'years' => $years,
            'locked_years' => $this->repo->lockedYears(),
            'current_year' => (int) date('Y'),
            'default_year' => $years[0] ?? 2026,
        ];
    }

    public function store(): array
    {
        $actor = Auth::require('Admin');
        $in = TahunValidator::validateCreate(Http::body());
        $created = $this->repo->create(
            $in['tahun'],
            $in['keterangan'],
            (int) $actor['id'],
            $in['copy_from'],
            $in['copy_ruas'],
            $in['copy_jembatan'],
        );
        AuditLog::record('tambah', 'tahun', (string) $created['tahun'], null, $created, 'berhasil', $actor);

        return ['data' => $created];
    }

    /** POST /api/tahun/{year}/kunci — Khusus Super Admin: kunci atau buka kunci data satu tahun. */
    public function setLock(int|string $year): array
    {
        $year = (int) $year;
        $actor = Auth::require('Super Admin');
        $years = $this->repo->listYears();
        TahunValidator::validateYear($year, $years, 'tahun');
        $locked = TahunValidator::validateLock(Http::body());

        $before = $this->repo->findLockMeta($year);
        $after = $this->repo->setLock($year, $locked, (int) $actor['id']);
        AuditLog::record($locked ? 'kunci' : 'buka_kunci', 'tahun', (string) $year, $before, $after, 'berhasil', $actor);

        return ['data' => $after];
    }

    /** POST /api/tahun/kunci-lewat — Khusus Super Admin: kunci seluruh tahun yang sudah lewat (< tahun sekarang). */
    public function lockPastYears(): array
    {
        $actor = Auth::require('Super Admin');
        $currentYear = (int) date('Y');
        $years = $this->repo->listYears();
        $lockedNow = [];
        foreach ($years as $y) {
            if ($y < $currentYear && ! $this->repo->isLocked($y)) {
                $before = $this->repo->findLockMeta($y);
                $after = $this->repo->setLock($y, true, (int) $actor['id']);
                AuditLog::record('kunci', 'tahun', (string) $y, $before, $after, 'berhasil', $actor);
                $lockedNow[] = $y;
            }
        }

        return [
            'ok' => true,
            'locked_years' => $lockedNow,
            'count' => count($lockedNow),
            'current_year' => $currentYear,
        ];
    }

    /** POST /api/tahun/{year}/hapus-data — Hapus seluruh data (atau modul terpilih) pada 1 tahun. Khusus Super Admin. */
    public function purgeYear(int|string $year): array
    {
        $year = (int) $year;
        $actor = Auth::require('Super Admin');
        $years = $this->repo->listYears();
        TahunValidator::validateYear($year, $years, 'tahun');
        $this->repo->assertNotLocked($year, 'menghapus data tahun');

        $in = TahunValidator::validatePurge($year, Http::body());
        if ($in['hapus_tahun'] && count($years) <= 1) {
            throw new HttpException(422, 'Tidak dapat menghapus satu-satunya tahun inventaris yang tersisa.', [
                'hapus_tahun' => 'Sisakan minimal satu tahun inventaris di sistem.',
            ]);
        }

        $stats = $this->repo->allWithStats();
        $before = null;
        foreach ($stats as $row) {
            if ((int) $row['tahun'] === $year) {
                $before = $row;
                break;
            }
        }

        $result = $this->repo->purgeYear(
            $year,
            $in['modules'],
            $in['hapus_tahun'],
            $in['hapus_dokumen_terkait'],
        );

        foreach ($result['deleted_files'] as $filePath) {
            UploadStorage::delete($filePath);
        }

        AuditLog::record(
            'hapus_data_tahun',
            'tahun',
            (string) $year,
            $before,
            $result['deleted'],
            'berhasil',
            $actor,
        );

        return [
            'ok' => true,
            'tahun' => $year,
            'deleted' => $result['deleted'],
        ];
    }
}
