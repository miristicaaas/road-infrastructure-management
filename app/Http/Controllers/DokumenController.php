<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Domain\KategoriDokumen;
use App\Http;
use App\HttpException;
use App\Repository\DokumenRepository;
use App\Repository\JembatanRepository;
use App\Repository\RiwayatRepository;
use App\Repository\RuasRepository;
use App\Repository\TahunRepository;
use App\Repository\TrotoarRepository;
use App\Storage\UploadStorage;
use App\Validation\DokumenValidator;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

final class DokumenController extends Controller
{
    public function __construct(
        private DokumenRepository $repo = new DokumenRepository,
        private RuasRepository $ruas = new RuasRepository,
        private JembatanRepository $jembatan = new JembatanRepository,
        private TrotoarRepository $trotoar = new TrotoarRepository,
        private RiwayatRepository $riwayat = new RiwayatRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    public function index(): array
    {
        Auth::require();
        $q = request()->query();
        $filter = [
            'objek' => (string) ($q['objek'] ?? ''),
            'ref' => (string) ($q['ref'] ?? ''),
            'kategori' => (string) ($q['kategori'] ?? ''),
            'tahun' => (string) ($q['tahun'] ?? ''),
            'q' => (string) ($q['q'] ?? ''),
            'sort' => (string) ($q['sort'] ?? 'tanggal'),
            'dir' => (string) ($q['dir'] ?? 'desc'),
        ];
        if (isset($q['page'])) {
            $page = max(1, (int) $q['page']);
            $perPage = max(1, min(200, (int) ($q['per_page'] ?? 50)));

            return $this->repo->paginate($filter, $page, $perPage);
        }

        return ['data' => $this->repo->all($filter)];
    }

    /** GET /api/dokumen/kategori */
    public function kategori(): array
    {
        Auth::require();

        return ['data' => $this->repo->kategori()];
    }

    public function show(int|string $id): array
    {
        Auth::require();

        return ['data' => $this->findOrFail((int) $id)];
    }

    /** GET /api/dokumen/{id}/berkas[?unduh=1] */
    public function berkas(int|string $id): BinaryFileResponse
    {
        $id = (int) $id;
        Auth::require();
        $doc = $this->findOrFail($id);
        if (! in_array($doc['objek'], ['ruas', 'jbt', 'trotoar'], true)) {
            throw new HttpException(403, 'Objek dokumen tidak dikenali.');
        }
        $path = $this->repo->filePath($id);
        if ($path === null) {
            throw new HttpException(404, 'Dokumen ini tidak memiliki berkas unggahan.');
        }

        return UploadStorage::response($path, $doc['file_nama'] ?? 'berkas', request()->query->has('unduh'));
    }

    public function store(): array
    {
        Auth::require('Admin');
        $d = $this->prepare(Http::input());
        $this->assertDocumentUnlocked($d, 'menambah dokumen');
        $file = request()->file('berkas');
        if ($file === null && $d['url'] === '') {
            throw new HttpException(422, 'Data tidak valid.', ['berkas' => 'Unggah berkas atau isi tautan dokumen.']);
        }
        $stored = $file ? UploadStorage::store($file) : null;
        try {
            $id = $this->repo->create($d, $stored);
        } catch (\Throwable $e) {
            UploadStorage::delete($stored['path'] ?? null);
            throw $e;
        }
        $after = $this->findOrFail($id);
        AuditLog::record('tambah', 'dokumen', (string) $id, null, $after);

        return ['data' => $after];
    }

    /** POST /api/dokumen/{id} */
    public function update(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $before = $this->findOrFail($id);
        $this->assertDocumentUnlocked($before, 'mengubah dokumen');
        $oldPath = $this->repo->filePath($id);
        $d = $this->prepare(Http::input());
        $this->assertDocumentUnlocked($d, 'mengubah dokumen');
        $file = request()->file('berkas');
        if ($file === null && $d['url'] === '' && $oldPath === null) {
            throw new HttpException(422, 'Data tidak valid.', ['berkas' => 'Unggah berkas atau isi tautan dokumen.']);
        }
        $stored = $file ? UploadStorage::store($file) : null;
        try {
            $this->repo->update($id, $d, $stored);
        } catch (\Throwable $e) {
            UploadStorage::delete($stored['path'] ?? null);
            throw $e;
        }
        if ($stored) {
            UploadStorage::delete($oldPath);
        }
        $after = $this->findOrFail($id);
        AuditLog::record('ubah', 'dokumen', (string) $id, $before, $after);

        return ['data' => $after];
    }

    public function destroy(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $before = $this->findOrFail($id);
        $this->assertDocumentUnlocked($before, 'menghapus dokumen');
        $path = $this->repo->filePath($id);
        if (! $this->repo->delete($id)) {
            throw new HttpException(404, 'Dokumen tidak ditemukan.');
        }
        UploadStorage::delete($path);
        AuditLog::record('hapus', 'dokumen', (string) $id, $before);

        return ['ok' => true];
    }

    private function prepare(array $in): array
    {
        $d = DokumenValidator::validate($in);
        $d['kategori'] = KategoriDokumen::cocok($d['kategori'], $this->repo->kategori()) ?? $d['kategori'];
        $d['ruas_id'] = null;
        $d['jembatan_no'] = null;
        $d['trotoar_tahun'] = null;
        $d['trotoar_no'] = null;

        if ($d['objek'] === 'ruas') {
            $ruas = ctype_digit($d['ref']) ? $this->ruas->find((int) $d['ref']) : null;
            if (! $ruas) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Ruas tidak ditemukan.']);
            }
            $d['ruas_id'] = $ruas['id'];
            $canonicalRef = (string) $ruas['id'];
        } elseif ($d['objek'] === 'jbt') {
            if (! $this->jembatan->existsMaster($d['ref'])) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Jembatan tidak ditemukan.']);
            }
            $d['jembatan_no'] = $d['ref'];
            $canonicalRef = $d['ref'];
        } else {
            $parts = preg_split('/[:\-\/]/', $d['ref']);
            if (! $parts || count($parts) !== 2 || ! ctype_digit($parts[0]) || ! ctype_digit($parts[1])) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Referensi trotoar harus berformat tahun:nomor.']);
            }
            $year = (int) $parts[0];
            $no = (int) $parts[1];
            if (! $this->trotoar->find($year, $no)) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Data trotoar tidak ditemukan.']);
            }
            $d['trotoar_tahun'] = $year;
            $d['trotoar_no'] = $no;
            $canonicalRef = "{$year}:{$no}";
            $d['ref'] = $canonicalRef;
        }

        if ($d['riwayat_id'] !== null) {
            $w = $this->riwayat->find($d['riwayat_id']);
            if (! $w || $w['objek'] !== $d['objek'] || (string) $w['ref'] !== $canonicalRef) {
                throw new HttpException(422, 'Data tidak valid.', ['riwayat_id' => 'Data kegiatan tidak sesuai dengan objek dokumen.']);
            }
        }

        return $d;
    }

    private function assertDocumentUnlocked(array $doc, string $context): void
    {
        if (($doc['objek'] ?? '') === 'trotoar') {
            $trYear = isset($doc['trotoar_tahun']) && $doc['trotoar_tahun'] !== null
                ? (int) $doc['trotoar_tahun']
                : (int) explode(':', (string) ($doc['ref'] ?? '0'))[0];
            if ($trYear > 0) {
                $this->tahun->assertNotLocked($trYear, $context);
            }
        }
        if (! empty($doc['riwayat_id'])) {
            $w = $this->riwayat->find((int) $doc['riwayat_id']);
            if ($w) {
                $this->tahun->assertNotLocked((int) $w['tahun'], $context);
            }
        }
    }

    private function findOrFail(int $id): array
    {
        return $this->repo->find($id) ?? throw new HttpException(404, 'Dokumen tidak ditemukan.');
    }
}
