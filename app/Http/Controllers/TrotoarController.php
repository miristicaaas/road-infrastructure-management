<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Http;
use App\HttpException;
use App\Repository\TahunRepository;
use App\Repository\TrotoarRepository;
use App\Validation\TahunValidator;
use App\Validation\TrotoarValidator;

final class TrotoarController extends Controller
{
    public function __construct(
        private TrotoarRepository $repo = new TrotoarRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    public function index(): array
    {
        Auth::require();
        $filter = [
            'tahun' => (string) (request()->query()['tahun'] ?? ''),
            'kecamatan' => (string) (request()->query()['kecamatan'] ?? ''),
            'kondisi' => (string) (request()->query()['kondisi'] ?? ''),
            'q' => (string) (request()->query()['q'] ?? ''),
            'sort' => (string) (request()->query()['sort'] ?? 'tahun'),
            'dir' => (string) (request()->query()['dir'] ?? 'desc'),
        ];
        if (array_key_exists('page', request()->query())) {
            $page = max(1, (int) request()->query()['page']);
            $perPage = max(1, min(200, (int) (request()->query()['per_page'] ?? 50)));

            return $this->repo->paginate($filter, $page, $perPage);
        }

        return ['data' => $this->repo->all($filter)];
    }

    public function show(int|string $year, int|string $no): array
    {
        $year = (int) $year;
        $no = (int) $no;
        Auth::require();
        $row = $this->findOrFail($year, $no);
        unset($row['nilai'], $row['pelaksana']);

        return ['data' => $row];
    }

    public function store(): array
    {
        Auth::require('Admin');
        $data = TrotoarValidator::validate(Http::body());
        TahunValidator::validateYear($data['tahun'], $this->tahun->listYears());
        $this->tahun->assertNotLocked($data['tahun'], 'menambah data trotoar');
        if ($this->repo->find($data['tahun'], $data['no'])) {
            throw new HttpException(409, 'Nomor trotoar pada tahun tersebut sudah dipakai.');
        }
        try {
            $this->repo->create($data);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                throw new HttpException(409, 'Nomor trotoar pada tahun tersebut sudah dipakai.');
            }
            throw $e;
        }
        $after = $this->findOrFail($data['tahun'], $data['no']);
        AuditLog::record('tambah', 'trotoar', $data['tahun'].':'.$data['no'], null, $after);

        return ['data' => $after];
    }

    public function update(int|string $year, int|string $no): array
    {
        $year = (int) $year;
        $no = (int) $no;
        Auth::require('Admin');
        $this->tahun->assertNotLocked($year, 'mengubah data trotoar');
        $before = $this->findOrFail($year, $no);
        $in = Http::body();
        $in['tahun'] = $year;
        $in['no'] = $no;
        $in += ['nilai' => $before['nilai'], 'pelaksana' => $before['pelaksana'], 'kondisi' => $before['kondisi']];
        $this->repo->update($year, $no, TrotoarValidator::validate($in));
        $after = $this->findOrFail($year, $no);
        AuditLog::record('ubah', 'trotoar', $year.':'.$no, $before, $after);

        return ['data' => $after];
    }

    public function destroy(int|string $year, int|string $no): array
    {
        $year = (int) $year;
        $no = (int) $no;
        Auth::require('Admin');
        $this->tahun->assertNotLocked($year, 'menghapus data trotoar');
        $before = $this->findOrFail($year, $no);
        $counts = $this->repo->relationCounts($year, $no);
        $blockers = self::formatBlockingRelations($counts);
        if ($blockers !== '') {
            throw new HttpException(409, "Trotoar ini masih memiliki {$blockers}. Hapus atau pindahkan data terkait terlebih dahulu.", ['relasi' => $counts]);
        }
        try {
            $deleted = $this->repo->delete($year, $no);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                throw new HttpException(409, 'Trotoar ini masih memiliki catatan kegiatan atau dokumen terkait.');
            }
            throw $e;
        }
        if (! $deleted) {
            throw new HttpException(404, 'Data trotoar tidak ditemukan.');
        }
        AuditLog::record('hapus', 'trotoar', $year.':'.$no, $before);

        return ['ok' => true];
    }

    public static function formatBlockingRelations(array $counts): string
    {
        $parts = [];
        foreach (['jembatan' => 'jembatan', 'riwayat' => 'kegiatan', 'dokumen' => 'dokumen'] as $k => $label) {
            if (($counts[$k] ?? 0) > 0) {
                $parts[] = "{$counts[$k]} {$label}";
            }
        }

        return implode(', ', $parts);
    }

    private function findOrFail(int $year, int $no): array
    {
        return $this->repo->find($year, $no) ?? throw new HttpException(404, 'Data trotoar tidak ditemukan.');
    }
}
