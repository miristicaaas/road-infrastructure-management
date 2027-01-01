<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Http;
use App\HttpException;
use App\Repository\JembatanRepository;
use App\Repository\RuasRepository;
use App\Repository\TahunRepository;
use App\Validation\JembatanValidator;

final class JembatanController extends Controller
{
    public function __construct(
        private JembatanRepository $repo = new JembatanRepository,
        private RuasRepository $ruas = new RuasRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    public function index(): array
    {
        Auth::require();
        $year = $this->queryYear();

        return ['data' => $this->repo->all($year), 'tahun' => $year];
    }

    public function show(string $no): array
    {
        Auth::require();
        $year = $this->queryYear();

        return [
            'data' => $this->findOrFail($no, $year),
            'tahun' => $year,
            'tahun_tersedia' => $this->repo->yearsForJembatan($no),
        ];
    }

    public function store(): array
    {
        Auth::require('Admin');
        $in = Http::body();
        $years = $this->tahun->listYears();
        $latest = $years[0] ?? 2026;
        $year = JembatanValidator::validateYear($in['tahun'] ?? $latest, $years);
        $this->tahun->assertNotLocked($year, 'menambah data jembatan');
        $no = trim((string) ($in['no'] ?? ''));
        JembatanValidator::assertKode($no);
        $data = $this->prepare($no, $in);
        if ($this->repo->find($no, $year)) {
            throw new HttpException(409, 'No. jembatan sudah dipakai.');
        }
        try {
            $this->repo->create($no, $data, $year, $year >= $latest);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                throw new HttpException(409, 'No. jembatan sudah dipakai.');
            }
            throw $e;
        }
        $after = $this->findOrFail($no, $year);
        AuditLog::record('tambah', 'jembatan', "$year:$no", null, $after);

        return ['data' => $after];
    }

    public function update(string $no): array
    {
        Auth::require('Admin');
        $years = $this->tahun->listYears();
        $latest = $years[0] ?? 2026;
        $year = $this->queryYear($years);
        $this->tahun->assertNotLocked($year, 'mengubah data jembatan');
        $before = $this->findOrFail($no, $year);
        // Kolom hasil impor koordinat tidak ikut form; pertahankan nilai lama bila tidak dikirim.
        $in = Http::body() + ['tipe_struktur' => $before['tipe_struktur'], 'sta' => $before['sta']];
        $this->repo->update($no, $this->prepare($no, $in), $year, $year >= $latest);
        $after = $this->findOrFail($no, $year);
        AuditLog::record('ubah', 'jembatan', "$year:$no", $before, $after);

        return ['data' => $after];
    }

    public function destroy(string $no): array
    {
        Auth::require('Admin');
        $year = $this->queryYear();
        $this->tahun->assertNotLocked($year, 'menghapus data jembatan');
        $before = $this->findOrFail($no, $year);
        if ($this->repo->remainingSnapshotCount($no, $year) === 0) {
            $counts = $this->repo->relationCounts($no);
            $blockers = TrotoarController::formatBlockingRelations($counts);
            if ($blockers !== '') {
                throw new HttpException(409, "Jembatan ini masih memiliki {$blockers}. Hapus atau pindahkan data terkait terlebih dahulu.", ['relasi' => $counts]);
            }
        }
        try {
            $deleted = $this->repo->delete($no, $year);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                throw new HttpException(409, 'Jembatan ini masih memiliki catatan kegiatan atau dokumen. Hapus data tersebut terlebih dahulu.');
            }
            throw $e;
        }
        if (! $deleted) {
            throw new HttpException(404, 'Jembatan tidak ditemukan.');
        }
        AuditLog::record('hapus', 'jembatan', "$year:$no", $before);

        return ['ok' => true];
    }

    /** @param ?list<int> $years */
    private function queryYear(?array $years = null): int
    {
        $years ??= $this->tahun->listYears();
        $default = $years[0] ?? 2026;

        return JembatanValidator::validateYear(request()->query()['tahun'] ?? $default, $years);
    }

    private function prepare(string $no, array $in): array
    {
        $data = JembatanValidator::validate($in);
        $data['ruas_id'] = $this->resolveRuasId($no, $data['ruas_id']);

        return $data;
    }

    /** Segmen ke-3 kode (bila angka) menentukan ruas; untuk JPO ruas bersifat opsional. */
    private function resolveRuasId(string $no, ?int $given): ?int
    {
        $segment = explode('.', $no)[2];
        $fromCode = ctype_digit($segment) ? (int) $segment : null;

        if ($fromCode !== null && $given !== null && $given !== $fromCode) {
            throw new HttpException(422, 'Data tidak valid.', [
                'ruas_id' => "Pilihan ruas tidak sesuai dengan nomor ruas pada kode jembatan ($fromCode).",
            ]);
        }
        $ruasId = $fromCode ?? $given;
        if ($ruasId !== null && ! $this->ruas->find($ruasId, null)) {
            throw new HttpException(422, 'Data tidak valid.', ['ruas_id' => "Ruas no. $ruasId belum ada."]);
        }

        return $ruasId;
    }

    private function findOrFail(string $no, int $year): array
    {
        return $this->repo->find($no, $year) ?? throw new HttpException(404, 'Jembatan tidak ditemukan.');
    }
}
