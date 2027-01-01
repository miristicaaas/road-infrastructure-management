<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Http;
use App\HttpException;
use App\Repository\RuasRepository;
use App\Repository\TahunRepository;
use App\Validation\RuasValidator;
use App\Validation\TahunValidator;

final class RuasController extends Controller
{
    public function __construct(
        private RuasRepository $repo = new RuasRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    public function index(): array
    {
        Auth::require();
        if ((request()->query()['master'] ?? '') === '1') {
            return ['data' => $this->repo->all(null)];
        }
        $year = $this->queryYear();

        return ['data' => $this->repo->all($year), 'tahun' => $year];
    }

    public function show(int|string $id): array
    {
        $id = (int) $id;
        Auth::require();
        if ((request()->query()['master'] ?? '') === '1') {
            return ['data' => $this->findOrFail($id, null)];
        }
        $year = $this->queryYear();
        $data = $this->repo->find($id, $year);
        if ($data === null) {
            throw new HttpException(404, "Data ruas no. {$id} belum ada untuk tahun {$year}.");
        }

        return ['data' => $data, 'tahun' => $year, 'tahun_tersedia' => $this->repo->yearsForRuas($id)];
    }

    public function store(): array
    {
        Auth::require('Admin');
        $in = Http::body();
        $years = $this->tahun->listYears();
        $latest = $years[0] ?? 2026;
        $year = TahunValidator::validateYear($in['tahun'] ?? $latest, $years);
        $this->tahun->assertNotLocked($year, 'menambah data ruas jalan');
        $id = RuasValidator::validateId($in['id'] ?? null);
        $data = RuasValidator::validate($in);
        if ($this->repo->find($id, $year)) {
            throw new HttpException(409, "No. ruas {$id} sudah dipakai pada tahun {$year}.");
        }
        try {
            $this->repo->create($id, $data, $year, $year >= $latest);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                throw new HttpException(409, "No. ruas {$id} sudah dipakai pada tahun {$year}.");
            }
            throw $e;
        }
        $after = $this->findOrFail($id, $year);
        AuditLog::record('tambah', 'ruas', "{$year}:{$id}", null, $after);

        return ['data' => $after];
    }

    public function update(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $years = $this->tahun->listYears();
        $latest = $years[0] ?? 2026;
        $year = $this->queryYear($years);
        $this->tahun->assertNotLocked($year, 'mengubah data ruas jalan');
        $before = $this->findOrFail($id, $year);
        $this->repo->update($id, RuasValidator::validate(Http::body()), $year, $year >= $latest);
        $after = $this->findOrFail($id, $year);
        AuditLog::record('ubah', 'ruas', "{$year}:{$id}", $before, $after);

        return ['data' => $after];
    }

    public function destroy(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $year = $this->queryYear();
        $this->tahun->assertNotLocked($year, 'menghapus data ruas jalan');
        $before = $this->findOrFail($id, $year);
        if ($this->repo->remainingSnapshotCount($id, $year) === 0) {
            $counts = $this->repo->relationCounts($id);
            $blockers = TrotoarController::formatBlockingRelations($counts);
            if ($blockers !== '') {
                throw new HttpException(409, "Ruas ini masih memiliki {$blockers}. Hapus atau pindahkan data terkait terlebih dahulu.", ['relasi' => $counts]);
            }
        }
        try {
            $deleted = $this->repo->delete($id, $year);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                throw new HttpException(409, 'Ruas ini masih memiliki jembatan, catatan kegiatan, atau dokumen. Hapus atau pindahkan data tersebut terlebih dahulu.');
            }
            throw $e;
        }
        if (! $deleted) {
            throw new HttpException(404, 'Ruas tidak ditemukan.');
        }
        AuditLog::record('hapus', 'ruas', "{$year}:{$id}", $before);

        return ['ok' => true];
    }

    /** @param ?list<int> $years */
    private function queryYear(?array $years = null): int
    {
        $years ??= $this->tahun->listYears();
        $default = $years[0] ?? 2026;

        return TahunValidator::validateYear(request()->query()['tahun'] ?? $default, $years);
    }

    private function findOrFail(int $id, ?int $year): array
    {
        return $this->repo->find($id, $year) ?? throw new HttpException(404, 'Ruas tidak ditemukan.');
    }
}
