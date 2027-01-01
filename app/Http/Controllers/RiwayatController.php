<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Config;
use App\Domain\PemeliharaanSync;
use App\Http;
use App\HttpException;
use App\Repository\JembatanRepository;
use App\Repository\RiwayatRepository;
use App\Repository\RuasRepository;
use App\Repository\TahunRepository;
use App\Repository\TrotoarRepository;
use App\Storage\UploadStorage;
use App\Validation\ImportNormalizer;
use App\Validation\RiwayatValidator;
use App\Validation\UserValidator;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

final class RiwayatController extends Controller
{
    private const TOLERANSI_KM = 0.002;

    private const PESAN_TANPA_CATATAN = 'Kegiatan ini dicatat dengan versi lama, jadi kondisi aset tidak diubah otomatis. Periksa kondisi asetnya.';

    public function __construct(
        private RiwayatRepository $repo = new RiwayatRepository,
        private RuasRepository $ruas = new RuasRepository,
        private JembatanRepository $jembatan = new JembatanRepository,
        private TrotoarRepository $trotoar = new TrotoarRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    /** GET /api/riwayat?objek=ruas&ref=12&tahun=2026&kecamatan=...&jenis=...&q=... */
    public function index(): array
    {
        Auth::require();
        $q = request()->query();

        return ['data' => $this->repo->all([
            'objek' => (string) ($q['objek'] ?? ''),
            'ref' => (string) ($q['ref'] ?? ''),
            'tahun' => (string) ($q['tahun'] ?? ''),
            'kecamatan' => (string) ($q['kecamatan'] ?? ''),
            'jenis' => (string) ($q['jenis'] ?? ''),
            'q' => (string) ($q['q'] ?? ''),
        ])];
    }

    public function show(int|string $id): array
    {
        $id = (int) $id;
        Auth::require();

        return ['data' => $this->findOrFail($id)];
    }

    /** GET /api/riwayat/{id}/foto/{fotoId}[?unduh=1] */
    public function foto(int|string $id, int|string $fotoId): BinaryFileResponse
    {
        Auth::require();
        $path = $this->repo->fotoPath((int) $id, (int) $fotoId);
        if ($path === null) {
            throw new HttpException(404, 'Foto kegiatan tidak ditemukan.');
        }
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));

        return UploadStorage::response($path, "kegiatan-{$id}-foto-{$fotoId}.{$ext}", request()->query->has('unduh'));
    }

    /**
     * POST /api/riwayat/{id}/foto — menambah satu foto.
     *
     * Foto dikirim satu per satu supaya jumlahnya tidak terbentur batas PHP
     * (max_file_uploads dan post_max_size berlaku per permintaan).
     */
    public function storeFoto(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $riwayat = $this->findOrFail($id);
        $this->assertRecordUnlocked($riwayat, 'menambah foto kegiatan');
        $data = RiwayatValidator::foto(Http::input(), $riwayat['mode_foto']);
        $file = request()->file('foto');
        if (! $file instanceof UploadedFile) {
            throw new HttpException(422, 'Data tidak valid.', ['foto' => 'Pilih satu berkas foto untuk diunggah.']);
        }

        $stored = UploadStorage::storeImage($file, 'foto');
        try {
            $fotoId = $this->repo->addFoto($id, $data['kategori'], $stored['path'], $data['keterangan']);
        } catch (\Throwable $e) {
            UploadStorage::delete($stored['path']);
            throw $e;
        }
        $foto = ['id' => $fotoId] + $data + ['url' => "/api/riwayat/{$id}/foto/{$fotoId}"];
        AuditLog::record('tambah', 'riwayat', (string) $id, null, ['foto' => [$foto]]);

        return ['data' => $foto];
    }

    public function store(): array
    {
        Auth::require('Admin');
        $in = Http::input();
        $autoSync = self::parseAutoSync($in);
        $komponenTarget = self::parseKomponenTarget($in);

        $prepared = $this->prepare($in);
        $modeFoto = RiwayatValidator::modeFoto($in);
        $this->assertRecordUnlocked($prepared, 'menambah data kegiatan');

        $id = $this->repo->create($prepared, $modeFoto);
        $sync = $this->terapkanKeAset($id, $prepared, $komponenTarget, $autoSync);

        $after = $this->findOrFail($id);
        AuditLog::record('tambah', 'riwayat', (string) $id, null, $after);

        return ['data' => $after, 'sync' => $sync];
    }

    public function import(): array
    {
        Auth::require('Admin');
        $in = Http::body();
        $items = $in['rows'] ?? $in['items'] ?? null;
        $maxRows = Config::importMaxRows();
        if (! is_array($items) || ! $items || count($items) > $maxRows) {
            throw new HttpException(422, 'Data impor tidak valid.', ['rows' => "Impor harus berisi 1 sampai {$maxRows} baris."]);
        }

        $prepared = [];
        $errors = [];
        $warnings = [];
        $ids = [];
        foreach (array_values($items) as $index => $item) {
            if (! is_array($item)) {
                $errors[$index + 2] = ['baris' => 'Format baris tidak valid.'];

                continue;
            }
            $sourceRow = filter_var($item['_row'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 2]]);
            $row = $sourceRow === false ? $index + 2 : $sourceRow;
            $id = null;
            if (isset($item['id']) && trim((string) $item['id']) !== '') {
                $id = ImportNormalizer::parseInteger($item['id'], $idWarn);
                if ($idWarn !== null) {
                    $warnings[] = ['row' => $row, 'field' => 'id', 'message' => $idWarn];
                }
                if ($id === null || $id < 1) {
                    $errors[$row] = ['id' => 'ID kegiatan harus bilangan bulat positif atau kosong.'];

                    continue;
                }
                if (isset($ids[$id])) {
                    $errors[$row] = ['id' => 'ID kegiatan muncul lebih dari sekali dalam berkas.'];

                    continue;
                }
                $ids[$id] = true;
            }
            try {
                $rowWarns = [];
                $data = $this->prepare($item, true, $rowWarns);
                $this->assertRecordUnlocked($data, 'mengimpor data kegiatan');
                $prepared[] = ['id' => $id, 'data' => $data];
                foreach ($rowWarns as $w) {
                    $warnings[] = ['row' => $row, 'field' => $w['field'], 'message' => $w['message']];
                }
            } catch (HttpException $e) {
                $errors[$row] = $e->details ?: ['baris' => $e->getMessage()];
            }
        }
        if ($errors) {
            throw new HttpException(422, 'Impor dibatalkan karena ada data yang tidak valid.', ['rows' => $errors, 'warnings' => $warnings]);
        }

        $existingMap = $this->repo->findMany(array_keys($ids));
        foreach ($prepared as $entry) {
            $before = $entry['id'] !== null ? ($existingMap[$entry['id']] ?? null) : null;
            if ($before !== null) {
                $this->assertRecordUnlocked($before, 'mengimpor pembaruan data kegiatan');
            }
        }
        $savedIds = $this->repo->upsertBatch($prepared);
        $syncedAssets = 0;
        foreach ($prepared as $i => $entry) {
            $before = $entry['id'] !== null ? ($existingMap[$entry['id']] ?? null) : null;
            $res = $this->syncImportedEntry($savedIds[$i], $before, $entry['data']);
            if ($res['updated']) {
                $syncedAssets++;
            }
        }
        AuditLog::record('impor', 'riwayat', 'impor', null, [
            'jumlah' => count($prepared),
            'aset_diperbarui' => $syncedAssets,
            'peringatan' => count($warnings),
        ]);

        return ['ok' => true, 'processed' => count($prepared), 'synced_assets' => $syncedAssets, 'warnings' => $warnings];
    }

    public function update(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $before = $this->findOrFail($id);
        $this->assertRecordUnlocked($before, 'mengubah data kegiatan');
        $efek = $this->efekKegiatan($before);
        $in = Http::input();
        $autoSync = self::parseAutoSync($in);
        $komponenTarget = self::parseKomponenTarget($in);

        foreach (['nilai', 'sumber_dana', 'kontraktor'] as $field) {
            if (! array_key_exists($field, $in)) {
                $in[$field] = $before[$field];
            }
        }
        $prepared = $this->prepare($in);
        $this->assertRecordUnlocked($prepared, 'mengubah data kegiatan');

        $modeFoto = RiwayatValidator::modeFoto($in, $before['mode_foto']);
        $ubahFoto = RiwayatValidator::ubahFoto($in, $modeFoto);
        $hapusFoto = array_map('intval', is_array($in['hapus_foto'] ?? null) ? $in['hapus_foto'] : []);

        foreach ($this->repo->update($id, $prepared, $modeFoto, $ubahFoto, $hapusFoto) as $path) {
            UploadStorage::delete($path);
        }

        $sync = ['updated' => false, 'summary' => ''];
        $komponenTarget ??= $prepared['objek'] === 'jbt' ? $before['komponen_target'] : null;
        $komponenBerubah = $prepared['objek'] === 'jbt' && $komponenTarget !== $before['komponen_target'];
        if ($autoSync && ($komponenBerubah || PemeliharaanSync::hasSyncChanges($before, $prepared))) {
            $sync = $this->gantiEfekPadaAset($id, $efek, $prepared, $komponenTarget);
        }

        $after = $this->findOrFail($id);
        AuditLog::record('ubah', 'riwayat', (string) $id, $before, $after);

        return ['data' => $after, 'sync' => $sync];
    }

    public function destroy(int|string $id): array
    {
        $id = (int) $id;
        Auth::require('Admin');
        $before = $this->findOrFail($id);
        $this->assertRecordUnlocked($before, 'menghapus data kegiatan');
        $efek = $this->efekKegiatan($before);
        $this->assertEfekUnlocked($efek, 'menghapus data kegiatan');
        $oldFotos = $this->repo->fotoPaths($id);
        if (! $this->repo->delete($id)) {
            throw new HttpException(404, 'Data kegiatan tidak ditemukan.');
        }
        array_map([UploadStorage::class, 'delete'], $oldFotos);
        $sync = $this->kembalikanAset($efek);
        AuditLog::record('hapus', 'riwayat', (string) $id, $before);

        return ['ok' => true, 'sync' => $sync];
    }

    /**
     * Sinkronisasi idempoten untuk baris impor pemeliharaan:
     * - Baris baru: terapkan ke aset.
     * - Baris lama yang field sinkronisasinya tidak berubah: lewati agar tidak bergeser ganda.
     * - Baris lama yang berubah: balikkan efek lama lalu terapkan efek baru.
     */
    public function syncImportedEntry(int $id, ?array $before, array $after): array
    {
        if ($before === null) {
            return $this->terapkanKeAset($id, $after, null, true);
        }
        if (! PemeliharaanSync::hasSyncChanges($before, $after)) {
            return ['updated' => false, 'objek' => $after['objek'], 'tahun' => $after['tahun'], 'summary' => ''];
        }

        return $this->gantiEfekPadaAset($id, $this->efekKegiatan($before), $after, $after['objek'] === 'jbt' ? $before['komponen_target'] : null);
    }

    /** Menerapkan kegiatan ke aset lalu mencatat perubahan yang benar-benar terjadi. */
    private function terapkanKeAset(int $id, array $d, ?array $komponenTarget, bool $autoSync): array
    {
        $sync = $this->syncAssetFromPemeliharaan($d, $komponenTarget, $autoSync);
        $this->repo->simpanEfekKondisi($id, $sync['efek'] ?? []);
        unset($sync['efek']);

        return $sync;
    }

    /** Mengembalikan perubahan lama lalu menerapkan yang baru. Kegiatan lama tanpa catatan perubahan tidak menyentuh aset. */
    private function gantiEfekPadaAset(int $id, ?array $efek, array $d, ?array $komponenTarget): array
    {
        if ($efek === null) {
            return ['updated' => false, 'summary' => self::PESAN_TANPA_CATATAN];
        }
        $this->assertEfekUnlocked($efek, 'mengubah data kegiatan');
        $this->kembalikanAset($efek);

        return $this->terapkanKeAset($id, $d, $komponenTarget, true);
    }

    /** Perubahan kondisi yang tercatat; kegiatan lama yang tidak mengisi kondisi sesudah pasti tidak mengubah kondisi aset. */
    private function efekKegiatan(array $riwayat): ?array
    {
        return $this->repo->efekKondisi($riwayat['id']) ?? ($riwayat['kondisi_sesudah'] === null ? [] : null);
    }

    /** Tahun aset yang diubah bisa berbeda dari tahun kegiatan bila kegiatan pernah dipindah tahun tanpa sinkronisasi. */
    private function assertEfekUnlocked(?array $efek, string $context): void
    {
        if ($efek) {
            $this->tahun->assertNotLocked((int) $efek['tahun'], $context);
        }
    }

    /** Memperbarui data Ruas Jalan, Jembatan, atau Trotoar secara otomatis berdasarkan pemeliharaan. */
    public function syncAssetFromPemeliharaan(array $d, ?array $komponenTarget = null, bool $autoSync = true): array
    {
        if (! $autoSync) {
            return ['updated' => false, 'objek' => $d['objek'], 'tahun' => $d['tahun'], 'summary' => 'Sinkronisasi otomatis dinonaktifkan oleh pengguna.'];
        }

        $years = $this->tahun->listYears();
        $latestYear = $years[0] ?? 2026;
        $tahun = (int) $d['tahun'];
        $yearRegistered = in_array($tahun, $years, true);
        $syncMaster = $tahun >= $latestYear;

        if ($d['objek'] === 'ruas' && $d['ruas_id'] !== null) {
            if ($d['kondisi_sesudah'] === null || $d['panjang'] <= 0.0) {
                return ['updated' => false, 'objek' => 'ruas', 'tahun' => $tahun, 'summary' => ''];
            }
            if (! $yearRegistered) {
                return ['updated' => false, 'objek' => 'ruas', 'tahun' => $tahun, 'summary' => "Tahun {$tahun} belum terdaftar di Kelola Tahun sehingga kondisi ruas tahun tersebut tidak diubah."];
            }
            $ruasId = (int) $d['ruas_id'];
            $snap = $this->ruas->find($ruasId, $tahun) ?? $this->ruas->find($ruasId, null);
            if (! $snap) {
                return ['updated' => false, 'objek' => 'ruas', 'tahun' => $tahun, 'summary' => ''];
            }
            $calc = PemeliharaanSync::applyRuasCondition(
                $snap['kondisi'],
                (float) $snap['panjang'],
                (float) $d['panjang'],
                $d['kondisi_sebelum'],
                $d['kondisi_sesudah'],
            );
            if (! $calc['changed']) {
                return ['updated' => false, 'objek' => 'ruas', 'tahun' => $tahun, 'summary' => ''];
            }
            $updated = array_merge($snap, ['kondisi' => $calc['kondisi']]);
            $this->ruas->update($ruasId, $updated, $tahun, $syncMaster);
            AuditLog::record('ubah', 'ruas', "{$tahun}:{$ruasId}", $snap, $this->ruas->find($ruasId, $tahun));

            return [
                'updated' => true, 'objek' => 'ruas', 'tahun' => $tahun, 'summary' => $calc['summary']." (Tahun {$tahun})",
                'efek' => ['objek' => 'ruas', 'kunci' => (string) $ruasId, 'tahun' => $tahun, 'sebelum' => $snap['kondisi'], 'sesudah' => $calc['kondisi']],
            ];
        }

        if ($d['objek'] === 'jbt' && $d['jembatan_no'] !== null) {
            if ($d['kondisi_sesudah'] === null) {
                return ['updated' => false, 'objek' => 'jbt', 'tahun' => $tahun, 'summary' => ''];
            }
            if (! $yearRegistered) {
                return ['updated' => false, 'objek' => 'jbt', 'tahun' => $tahun, 'summary' => "Tahun {$tahun} belum terdaftar di Kelola Tahun sehingga kondisi jembatan tahun tersebut tidak diubah."];
            }
            $no = (string) $d['jembatan_no'];
            $snap = $this->jembatan->find($no, $tahun) ?? $this->jembatan->find($no, null);
            if (! $snap) {
                return ['updated' => false, 'objek' => 'jbt', 'tahun' => $tahun, 'summary' => ''];
            }
            $calc = PemeliharaanSync::applyJembatanCondition(
                $snap['kondisi'],
                $d['kondisi_sebelum'],
                $d['kondisi_sesudah'],
                $komponenTarget,
            );
            if (! $calc['changed']) {
                return ['updated' => false, 'objek' => 'jbt', 'tahun' => $tahun, 'summary' => ''];
            }
            $updated = array_merge($snap, ['kondisi' => $calc['kondisi']]);
            $this->jembatan->upsertBatchForYear($tahun, [['no' => $no, 'data' => $updated]], $syncMaster);
            AuditLog::record('ubah', 'jembatan', "{$tahun}:{$no}", $snap, $this->jembatan->find($no, $tahun));

            return [
                'updated' => true, 'objek' => 'jbt', 'tahun' => $tahun, 'summary' => $calc['summary']." (Tahun {$tahun})",
                'efek' => ['objek' => 'jbt', 'kunci' => $no, 'tahun' => $tahun, 'sebelum' => $snap['kondisi'], 'sesudah' => $calc['kondisi'], 'komponen' => $komponenTarget ?? []],
            ];
        }

        if ($d['objek'] === 'trotoar' && $d['trotoar_tahun'] !== null && $d['trotoar_no'] !== null) {
            $tTahun = (int) $d['trotoar_tahun'];
            $tNo = (int) $d['trotoar_no'];
            $snap = $this->trotoar->find($tTahun, $tNo);
            if (! $snap) {
                return ['updated' => false, 'objek' => 'trotoar', 'tahun' => $tTahun, 'summary' => ''];
            }
            $calc = PemeliharaanSync::applyTrotoarUpdate($snap, $d);
            if (! $calc['changed']) {
                return ['updated' => false, 'objek' => 'trotoar', 'tahun' => $tTahun, 'summary' => ''];
            }
            $this->trotoar->update($tTahun, $tNo, $calc['data']);
            AuditLog::record('ubah', 'trotoar', "{$tTahun}:{$tNo}", $snap, $this->trotoar->find($tTahun, $tNo));

            $efek = (int) $snap['kondisi'] === (int) $calc['data']['kondisi'] ? [] : [
                'objek' => 'trotoar', 'kunci' => (string) $tNo, 'tahun' => $tTahun,
                'sebelum' => [(int) $snap['kondisi']], 'sesudah' => [(int) $calc['data']['kondisi']],
            ];

            return ['updated' => true, 'objek' => 'trotoar', 'tahun' => $tTahun, 'summary' => $calc['summary'], 'efek' => $efek];
        }

        return ['updated' => false, 'objek' => $d['objek'], 'tahun' => $tahun, 'summary' => ''];
    }

    /** Mengembalikan kondisi aset dari catatan perubahan kegiatan yang diubah atau dihapus. */
    private function kembalikanAset(?array $efek): array
    {
        if ($efek === null) {
            return ['updated' => false, 'summary' => self::PESAN_TANPA_CATATAN];
        }
        if ($efek === []) {
            return ['updated' => false, 'summary' => ''];
        }
        $tahun = (int) $efek['tahun'];
        $kunci = (string) $efek['kunci'];
        $syncMaster = $tahun >= $this->tahun->latestYear();
        $calc = ['changed' => false, 'summary' => ''];

        if ($efek['objek'] === 'ruas') {
            $ruasId = (int) $kunci;
            $snap = $this->ruas->find($ruasId, $tahun);
            if (! $snap) {
                return ['updated' => false, 'summary' => ''];
            }
            $calc = PemeliharaanSync::revertRuasCondition($snap['kondisi'], (float) $snap['panjang'], $efek['sebelum'], $efek['sesudah']);
            if ($calc['changed']) {
                $this->ruas->update($ruasId, array_merge($snap, ['kondisi' => $calc['kondisi']]), $tahun, $syncMaster);
                AuditLog::record('ubah', 'ruas', "{$tahun}:{$ruasId}", $snap, $this->ruas->find($ruasId, $tahun));
            }
        } elseif ($efek['objek'] === 'jbt') {
            $snap = $this->jembatan->find($kunci, $tahun);
            if (! $snap) {
                return ['updated' => false, 'summary' => ''];
            }
            $calc = PemeliharaanSync::revertJembatanCondition($snap['kondisi'], $efek['sebelum'], $efek['sesudah']);
            if ($calc['changed']) {
                $this->jembatan->upsertBatchForYear($tahun, [['no' => $kunci, 'data' => array_merge($snap, ['kondisi' => $calc['kondisi']])]], $syncMaster);
                AuditLog::record('ubah', 'jembatan', "{$tahun}:{$kunci}", $snap, $this->jembatan->find($kunci, $tahun));
            }
        } elseif ($efek['objek'] === 'trotoar') {
            $no = (int) $kunci;
            $snap = $this->trotoar->find($tahun, $no);
            if (! $snap) {
                return ['updated' => false, 'summary' => ''];
            }
            $calc = PemeliharaanSync::revertTrotoarCondition($snap, (int) $efek['sebelum'][0], (int) $efek['sesudah'][0]);
            if ($calc['changed']) {
                $this->trotoar->update($tahun, $no, $calc['data']);
                AuditLog::record('ubah', 'trotoar', "{$tahun}:{$no}", $snap, $this->trotoar->find($tahun, $no));
            }
        }

        return $calc['changed']
            ? ['updated' => true, 'summary' => $calc['summary']]
            : ['updated' => false, 'summary' => 'Kondisi aset tidak dikembalikan karena sudah diubah lagi setelah kegiatan ini. Periksa kondisinya.'];
    }

    /** Memastikan objek yang ditangani ada dan panjang penanganan masuk akal. */
    public function prepare(array $in, bool $forImport = false, array &$warnings = []): array
    {
        if ($forImport) {
            $res = ImportNormalizer::validateRiwayat($in);
            $d = $res['data'];
            $warnings = array_merge($warnings, $res['warnings']);
        } else {
            $d = RiwayatValidator::validate($in);
        }
        $d['ruas_id'] = null;
        $d['jembatan_no'] = null;
        $d['trotoar_tahun'] = null;
        $d['trotoar_no'] = null;

        if ($d['objek'] === 'ruas') {
            $ruas = ctype_digit($d['ref'])
                ? ($this->ruas->find((int) $d['ref'], $d['tahun']) ?? $this->ruas->find((int) $d['ref']))
                : null;
            if (! $ruas) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Ruas tidak ditemukan.']);
            }
            if ($d['panjang'] <= 0 || $d['panjang'] > $ruas['panjang'] + self::TOLERANSI_KM) {
                throw new HttpException(422, 'Data tidak valid.', [
                    'panjang' => "Panjang yang ditangani harus lebih dari 0 dan tidak melebihi panjang ruas ({$ruas['panjang']} km).",
                ]);
            }
            $d['ruas_id'] = $ruas['id'];
        } elseif ($d['objek'] === 'jbt') {
            if (! $this->jembatan->existsMaster($d['ref'])) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Jembatan tidak ditemukan.']);
            }
            $d['jembatan_no'] = $d['ref'];
        } else {
            $parts = preg_split('/[:\-\/]/', $d['ref']);
            if (! $parts || count($parts) !== 2 || ! ctype_digit($parts[0]) || ! ctype_digit($parts[1])) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Referensi trotoar harus berformat tahun:nomor (atau tahun-nomor / tahun/nomor).']);
            }
            $year = (int) $parts[0];
            $no = (int) $parts[1];
            if (! $this->trotoar->find($year, $no)) {
                throw new HttpException(422, 'Data tidak valid.', ['ref' => 'Data trotoar tidak ditemukan.']);
            }
            $d['trotoar_tahun'] = $year;
            $d['trotoar_no'] = $no;
            $d['ref'] = "{$year}:{$no}";
        }

        return $d;
    }

    private function assertRecordUnlocked(array $d, string $context): void
    {
        $tahun = (int) ($d['tahun'] ?? 0);
        if ($tahun > 0) {
            $this->tahun->assertNotLocked($tahun, $context);
        }
        if (($d['objek'] ?? '') === 'trotoar') {
            $trYear = isset($d['trotoar_tahun']) && $d['trotoar_tahun'] !== null
                ? (int) $d['trotoar_tahun']
                : (int) explode(':', (string) ($d['ref'] ?? '0'))[0];
            if ($trYear > 0 && $trYear !== $tahun) {
                $this->tahun->assertNotLocked($trYear, $context);
            }
        }
    }

    private static function parseAutoSync(array $in): bool
    {
        if (! array_key_exists('auto_sync', $in)) {
            return true;
        }
        $parsed = UserValidator::parseBool($in['auto_sync']);

        return $parsed ?? (bool) $in['auto_sync'];
    }

    /** @return list<int>|null */
    private static function parseKomponenTarget(array $in): ?array
    {
        $raw = $in['komponen_target'] ?? null;
        if (is_array($raw)) {
            return array_values(array_map('intval', array_filter($raw, static fn ($v): bool => $v !== '' && $v !== null)));
        }
        if (is_string($raw) && trim($raw) !== '') {
            $parts = array_filter(array_map('trim', explode(',', $raw)), static fn ($v): bool => $v !== '');

            return array_values(array_map('intval', $parts));
        }

        return null;
    }

    private function findOrFail(int $id): array
    {
        return $this->repo->find($id) ?? throw new HttpException(404, 'Data kegiatan tidak ditemukan.');
    }
}
