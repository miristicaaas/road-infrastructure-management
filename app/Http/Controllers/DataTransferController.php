<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Config;
use App\Http;
use App\HttpException;
use App\Repository\JembatanRepository;
use App\Repository\RiwayatRepository;
use App\Repository\RuasRepository;
use App\Repository\TahunRepository;
use App\Repository\TrotoarRepository;
use App\Support\Wilayah;
use App\Validation\ImportNormalizer;
use App\Validation\JembatanValidator;
use App\Validation\RuasValidator;
use App\Validation\TahunValidator;

final class DataTransferController extends Controller
{
    /**
     * Kolom yang boleh tidak ada pada berkas untuk data yang sudah tersimpan (nilai lama dipertahankan).
     * Baris baru tetap wajib lengkap karena divalidasi setelah penggabungan.
     */
    public const RUAS_OPTIONAL = ['nama', 'kecamatan', 'panjang', 'lebar', 'akses', 'lhr', 'keterangan', 'maps_url', 'lat', 'lng'];

    public const JEMBATAN_OPTIONAL = ['nama', 'panjang', 'lebar', 'bentang', 'ruas_id', 'tipe_struktur', 'sta', 'maps_url', 'lat', 'lng'];

    private const KOMPONEN_JEMBATAN = ['atas', 'bawah', 'fondasi', 'lantai'];

    /** Padanan kode tipe tersimpan dengan teks pada Formulir DD-2, per komponen (sama dengan TIPE_DD2 di io.forms.js). */
    private const TIPE_DD2 = [
        ['G' => 'gelagar', 'P' => 'plat'],
        [],
        ['T' => 'tiang pancang', 'L' => 'langsung'],
        ['TA' => 'beton bertulang', 'K' => 'kayu'],
    ];

    public const TROTOAR_OPTIONAL = ['panjang', 'lebar', 'kondisi'];

    public const RIWAYAT_OPTIONAL = ['panjang', 'lokasi', 'uraian', 'sumber_dana', 'nilai', 'kontraktor', 'kondisi_sebelum', 'kondisi_sesudah'];

    public function __construct(
        private RuasRepository $ruas = new RuasRepository,
        private JembatanRepository $jembatan = new JembatanRepository,
        private TrotoarRepository $trotoar = new TrotoarRepository,
        private RiwayatRepository $riwayat = new RiwayatRepository,
        private TahunRepository $tahun = new TahunRepository,
    ) {}

    public function importRuas(): array
    {
        Auth::require('Admin');
        [$rows, $columns, $bodyYear, $dryRun] = $this->payload();
        $allowedYears = $this->tahun->listYears();
        $lockedMap = array_flip($this->tahun->lockedYears());
        $latestYear = $allowedYears[0] ?? 2026;
        $selectedYear = TahunValidator::validateYear($bodyYear ?? request()->query()['tahun'] ?? $latestYear, $allowedYears, 'tahun');

        $idsByYear = [];
        $allIds = [];
        foreach ($rows as $item) {
            $id = ImportNormalizer::parseInteger($item['id'] ?? null);
            if ($id === null || $id < 1 || $id > 4294967295) {
                continue;
            }
            $allIds[] = $id;
            $rawYear = $item['tahun'] ?? null;
            $y = ($rawYear !== null && trim((string) $rawYear) !== '')
                ? (ImportNormalizer::parseInteger($rawYear) ?? $selectedYear)
                : $selectedYear;
            if (in_array($y, $allowedYears, true)) {
                $idsByYear[$y][] = $id;
            }
        }
        $existingByYear = [];
        foreach ($idsByYear as $y => $ids) {
            $existingByYear[$y] = $this->ruas->findMany($ids, (int) $y);
        }
        $existingMaster = $this->ruas->findMany($allIds, null);

        $preparedByYear = [];
        $errors = [];
        $structuredErrors = [];
        $warnings = [];
        $seenKeys = [];
        $counts = ['baru' => 0, 'diperbarui' => 0, 'tidak_berubah' => 0];

        foreach ($rows as $index => $item) {
            $row = $this->rowNumber($item, $index);
            try {
                $rowYear = self::resolveRowYear($item, $selectedYear, $allowedYears, $yearWarn);
                if ($yearWarn !== null) {
                    $warnings[] = ['row' => $row, 'field' => 'tahun', 'message' => $yearWarn];
                }
                if (isset($lockedMap[$rowYear])) {
                    throw new HttpException(423, "Data tahun {$rowYear} sedang dikunci oleh Super Admin.", [
                        'tahun' => "Data tahun {$rowYear} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun sebelum mengimpor.",
                    ]);
                }
            } catch (HttpException $e) {
                $errMap = $e->details ?: ['tahun' => $e->getMessage()];
                $this->recordRowErrors($row, $item, $errMap, $errors, $structuredErrors);

                continue;
            }

            $rawId = trim((string) ($item['id'] ?? ''));
            if (preg_match('/^'.preg_quote(Wilayah::kode(), '/').'\.(\d+)$/', $rawId, $idMatch)) {
                $item['id'] = (string) (int) $idMatch[1];
                $warnings[] = ['row' => $row, 'field' => 'id', 'message' => "Kode ruas \"{$rawId}\" dibaca sebagai nomor ruas {$item['id']}."];
            }
            $parsedId = ImportNormalizer::parseInteger($item['id'] ?? null, $idWarn);
            if ($idWarn !== null) {
                $warnings[] = ['row' => $row, 'field' => 'id', 'message' => $idWarn];
            }
            try {
                $id = RuasValidator::validateId($parsedId ?? ($item['id'] ?? null));
            } catch (HttpException $e) {
                $errMap = $e->details ?: ['id' => $e->getMessage()];
                $this->recordRowErrors($row, $item, $errMap, $errors, $structuredErrors);

                continue;
            }

            $dupKey = "{$rowYear}:{$id}";
            if (isset($seenKeys[$dupKey])) {
                $this->recordRowErrors($row, $item, ['id' => "No. ruas {$id} (tahun {$rowYear}) muncul lebih dari sekali dalam berkas."], $errors, $structuredErrors);

                continue;
            }
            $seenKeys[$dupKey] = true;

            try {
                $existingSnap = $existingByYear[$rowYear][$id] ?? null;
                $existing = $existingSnap ?? $existingMaster[$id] ?? null;
                $merged = self::mergeOptionalColumns($item, $existing, $columns, self::RUAS_OPTIONAL);
                if (trim((string) ($merged['kecamatan'] ?? '')) === '' && ($existing['kecamatan'] ?? '') !== '') {
                    $merged['kecamatan'] = $existing['kecamatan'];
                    $warnings[] = [
                        'row' => $row,
                        'field' => 'kecamatan',
                        'message' => "Kecamatan kosong; memakai data tersimpan \"{$existing['kecamatan']}\".",
                    ];
                }
                if ($existing && ! array_intersect($columns ?? [], ['hotmix', 'lapen', 'beton', 'telford', 'tanah']) && ! array_filter((array) ($merged['perkerasan'] ?? []), static fn ($v) => (float) $v > 0)) {
                    $merged['perkerasan'] = $existing['perkerasan'];
                }
                if ($existing && ! array_intersect($columns ?? [], ['baik', 'sedang', 'rusak_ringan', 'rusak_berat']) && ! array_filter((array) ($merged['kondisi'] ?? []), static fn ($v) => (float) $v > 0)) {
                    $merged['kondisi'] = $existing['kondisi'];
                }
                $normalized = ImportNormalizer::validateRuas($merged);
                foreach ($normalized['warnings'] as $w) {
                    $warnings[] = ['row' => $row, 'field' => $w['field'], 'message' => $w['message']];
                }
                $data = $normalized['data'];
                self::tallyChange($counts, $existingSnap, $data, ['nama', 'kecamatan', 'akses', 'panjang', 'lebar', 'perkerasan', 'kondisi', 'lhr', 'keterangan', 'maps_url', 'lat', 'lng']);
                $preparedByYear[$rowYear][] = ['id' => $id, 'data' => $data];
            } catch (HttpException $e) {
                $errMap = $e->details ?: ['baris' => $e->getMessage()];
                $this->recordRowErrors($row, $item, $errMap, $errors, $structuredErrors);
            }
        }

        $yearsTouched = array_map('intval', array_keys($preparedByYear));
        sort($yearsTouched);
        $totalProcessed = $counts['baru'] + $counts['diperbarui'] + $counts['tidak_berubah'];

        if ($dryRun) {
            return $this->dryRunPayload($counts, $totalProcessed, $yearsTouched, $warnings, $errors, $structuredErrors);
        }
        $this->throwIfInvalid($errors, $warnings, $structuredErrors);

        foreach ($preparedByYear as $year => $batch) {
            $this->ruas->upsertBatchForYear((int) $year, $batch, (int) $year >= $latestYear);
        }

        AuditLog::record('impor', 'ruas', count($yearsTouched) === 1 ? (string) $yearsTouched[0] : 'impor', null, [
            'tahun' => $yearsTouched,
            'baru' => $counts['baru'],
            'diperbarui' => $counts['diperbarui'],
            'tidak_berubah' => $counts['tidak_berubah'],
            'jumlah' => $totalProcessed,
            'peringatan' => count($warnings),
        ]);

        return ['ok' => true, 'dry_run' => false, 'processed' => $totalProcessed, 'tahun' => $yearsTouched, 'warnings' => $warnings] + $counts;
    }

    public function importJembatan(): array
    {
        Auth::require('Admin');
        [$rows, $columns, $bodyYear, $dryRun] = $this->payload();
        $allowedYears = $this->tahun->listYears();
        $lockedMap = array_flip($this->tahun->lockedYears());
        $latestYear = $allowedYears[0] ?? 2026;
        $selectedYear = JembatanValidator::validateYear($bodyYear ?? request()->query()['tahun'] ?? $latestYear, $allowedYears);

        $kodeWarnings = [];
        foreach ($rows as $index => $item) {
            $rows[$index]['no'] = ImportNormalizer::normalizeKodeJembatan($item['no'] ?? '', $kodeWarnings[$index]);
        }

        $nosByYear = [];
        $allNos = [];
        $ruasIdsNeeded = [];
        foreach ($rows as $item) {
            $no = trim((string) ($item['no'] ?? ''));
            if ($no === '') {
                continue;
            }
            $allNos[] = $no;
            $parts = explode('.', $no);
            if (isset($parts[2]) && ctype_digit($parts[2])) {
                $ruasIdsNeeded[] = (int) $parts[2];
            }
            $rawYear = $item['tahun'] ?? null;
            $y = ($rawYear !== null && trim((string) $rawYear) !== '')
                ? (ImportNormalizer::parseInteger($rawYear) ?? $selectedYear)
                : $selectedYear;
            if (in_array($y, $allowedYears, true)) {
                $nosByYear[$y][] = $no;
            }
        }
        $existingByYear = [];
        foreach ($nosByYear as $y => $nos) {
            $existingByYear[$y] = $this->jembatan->findMany($nos, (int) $y);
        }
        $existingMaster = $this->jembatan->findManyMaster($allNos);
        $ruasLookup = $this->ruas->findMany($ruasIdsNeeded, null);

        $preparedByYear = [];
        $errors = [];
        $structuredErrors = [];
        $warnings = [];
        $seenKeys = [];
        $counts = ['baru' => 0, 'diperbarui' => 0, 'tidak_berubah' => 0];

        foreach ($rows as $index => $item) {
            $row = $this->rowNumber($item, $index);
            $no = trim((string) ($item['no'] ?? ''));
            try {
                $rowYear = self::resolveRowYear($item, $selectedYear, $allowedYears, $yearWarn);
                if ($yearWarn !== null) {
                    $warnings[] = ['row' => $row, 'field' => 'tahun', 'message' => $yearWarn];
                }
                if (isset($lockedMap[$rowYear])) {
                    throw new HttpException(423, "Data tahun {$rowYear} sedang dikunci oleh Super Admin.", [
                        'tahun' => "Data tahun {$rowYear} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun sebelum mengimpor.",
                    ]);
                }
                if ($kodeWarnings[$index] !== null) {
                    $warnings[] = ['row' => $row, 'field' => 'no', 'message' => $kodeWarnings[$index]];
                }
                JembatanValidator::assertKode($no);
                $dupKey = "{$rowYear}:{$no}";
                if (isset($seenKeys[$dupKey])) {
                    $this->recordRowErrors($row, $item, ['no' => "No. jembatan {$no} (tahun {$rowYear}) muncul lebih dari sekali dalam berkas."], $errors, $structuredErrors);

                    continue;
                }
                $seenKeys[$dupKey] = true;

                $existingSnap = $existingByYear[$rowYear][$no] ?? null;
                $masterSnap = $existingMaster[$no] ?? null;
                $merged = self::mergeOptionalColumns($item, $existingSnap ?? $masterSnap, $columns, self::JEMBATAN_OPTIONAL);
                $merged = self::mergeKomponenJembatan($merged, $existingSnap, $masterSnap, $columns);

                // Bila kolom Kecamatan tidak tersedia / kosong pada format lama (mis. 2022), isi otomatis dari data Ruas atau master Jembatan.
                $segment = explode('.', $no)[2];
                $fromCode = ctype_digit($segment) ? (int) $segment : null;
                $rawKec = trim((string) ($merged['kecamatan'] ?? ''));
                if ($rawKec === '') {
                    $fallbackKec = $existingSnap['kecamatan']
                        ?? $masterSnap['kecamatan']
                        ?? ($fromCode !== null ? ($ruasLookup[$fromCode]['kecamatan'] ?? null) : null);
                    if ($fallbackKec !== null && $fallbackKec !== '') {
                        $merged['kecamatan'] = $fallbackKec;
                        $warnings[] = [
                            'row' => $row,
                            'field' => 'kecamatan',
                            'message' => "Kecamatan kosong; diisi otomatis menjadi \"{$fallbackKec}\" dari data ruas/master.",
                        ];
                    }
                }

                $normalized = ImportNormalizer::validateJembatan($merged);
                $data = $normalized['data'];
                if ($fromCode !== null && $data['ruas_id'] !== null && $data['ruas_id'] !== $fromCode) {
                    throw new HttpException(422, 'Data tidak valid.', [
                        'ruas_id' => "Pilihan ruas tidak sesuai dengan nomor ruas pada kode jembatan ($fromCode).",
                    ]);
                }
                $data['ruas_id'] = $fromCode ?? $data['ruas_id'];
                $ruasExists = $data['ruas_id'] === null
                    || isset($ruasLookup[$data['ruas_id']])
                    || $this->ruas->find($data['ruas_id'], null) !== null;
                if (! $ruasExists) {
                    throw new HttpException(422, 'Data tidak valid.', [
                        'ruas_id' => "Ruas no. {$data['ruas_id']} belum ada. Impor data ruas lebih dahulu bila belum terdaftar.",
                    ]);
                }
                foreach ($normalized['warnings'] as $w) {
                    $warnings[] = ['row' => $row, 'field' => $w['field'], 'message' => $w['message']];
                }
                self::tallyChange($counts, $existingSnap, $data, ['nama', 'ruas_id', 'kecamatan', 'panjang', 'lebar', 'bentang', 'tipe', 'kondisi', 'tipe_struktur', 'sta', 'maps_url', 'lat', 'lng']);
                $preparedByYear[$rowYear][] = ['no' => $no, 'data' => $data];
            } catch (HttpException $e) {
                $errMap = $e->details ?: ['baris' => $e->getMessage()];
                $this->recordRowErrors($row, $item, $errMap, $errors, $structuredErrors);
            }
        }

        $yearsTouched = array_map('intval', array_keys($preparedByYear));
        sort($yearsTouched);
        $totalProcessed = $counts['baru'] + $counts['diperbarui'] + $counts['tidak_berubah'];

        if ($dryRun) {
            return $this->dryRunPayload($counts, $totalProcessed, $yearsTouched, $warnings, $errors, $structuredErrors);
        }
        $this->throwIfInvalid($errors, $warnings, $structuredErrors);

        foreach ($preparedByYear as $year => $batch) {
            $this->jembatan->upsertBatchForYear((int) $year, $batch, (int) $year >= $latestYear);
        }

        AuditLog::record('impor', 'jembatan', count($yearsTouched) === 1 ? (string) $yearsTouched[0] : 'impor', null, [
            'tahun' => $yearsTouched,
            'baru' => $counts['baru'],
            'diperbarui' => $counts['diperbarui'],
            'tidak_berubah' => $counts['tidak_berubah'],
            'jumlah' => $totalProcessed,
            'peringatan' => count($warnings),
        ]);

        return ['ok' => true, 'dry_run' => false, 'processed' => $totalProcessed, 'tahun' => $yearsTouched, 'warnings' => $warnings] + $counts;
    }

    public function importTrotoar(): array
    {
        Auth::require('Admin');
        [$rows, $columns, $bodyYear, $dryRun] = $this->payload();
        $allowedYears = $this->tahun->listYears();
        $lockedMap = array_flip($this->tahun->lockedYears());
        $latestYear = $allowedYears[0] ?? 2026;
        // Sama seperti Ruas & Jembatan: baris tanpa kolom Tahun memakai Tahun Tujuan di halaman Ekspor/Impor,
        // dan tahun pada baris harus sudah terdaftar di Kelola Tahun Inventaris.
        $selectedYear = TahunValidator::validateYear($bodyYear ?? request()->query()['tahun'] ?? $latestYear, $allowedYears, 'tahun');

        $candidatePairs = [];
        foreach ($rows as $item) {
            $rawYear = $item['tahun'] ?? null;
            $tahun = ($rawYear !== null && trim((string) $rawYear) !== '')
                ? ImportNormalizer::parseInteger($rawYear)
                : $selectedYear;
            $no = ImportNormalizer::parseInteger($item['no'] ?? null);
            if ($tahun !== null && $no !== null && $tahun >= 1 && $tahun <= 65535 && $no >= 1 && $no <= 65535) {
                $candidatePairs[] = ['tahun' => $tahun, 'no' => $no];
            }
        }
        $existingMap = $this->trotoar->findMany($candidatePairs);

        $prepared = [];
        $errors = [];
        $structuredErrors = [];
        $warnings = [];
        $keys = [];
        $yearsSeen = [];
        $counts = ['baru' => 0, 'diperbarui' => 0, 'tidak_berubah' => 0];

        foreach ($rows as $index => $item) {
            $row = $this->rowNumber($item, $index);
            try {
                // Nilai kontrak dan nama perusahaan (pelaksana) tidak diambil dari berkas impor;
                // nilai yang sudah tersimpan di database dipertahankan apa adanya.
                unset($item['nilai'], $item['pelaksana']);
                $rowYear = self::resolveRowYear($item, $selectedYear, $allowedYears, $yearWarn);
                if ($yearWarn !== null) {
                    $warnings[] = ['row' => $row, 'field' => 'tahun', 'message' => $yearWarn];
                }
                if (isset($lockedMap[$rowYear])) {
                    throw new HttpException(423, "Data tahun {$rowYear} sedang dikunci oleh Super Admin.", [
                        'tahun' => "Data tahun {$rowYear} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun sebelum mengimpor.",
                    ]);
                }
                $item['tahun'] = $rowYear;
                $no = ImportNormalizer::parseInteger($item['no'] ?? null);
                $existing = $no !== null ? ($existingMap["{$rowYear}:{$no}"] ?? null) : null;
                $merged = self::mergeOptionalColumns($item, $existing, $columns, self::TROTOAR_OPTIONAL);
                $merged['nilai'] = $existing['nilai'] ?? null;
                $merged['pelaksana'] = $existing['pelaksana'] ?? '';
                $normalized = ImportNormalizer::validateTrotoar($merged);
                $data = $normalized['data'];
                $key = $data['tahun'].':'.$data['no'];
                if (isset($keys[$key])) {
                    $this->recordRowErrors($row, $item, ['no' => 'Kombinasi tahun dan nomor muncul lebih dari sekali dalam berkas.'], $errors, $structuredErrors);

                    continue;
                }
                $keys[$key] = true;
                $yearsSeen[$data['tahun']] = true;
                foreach ($normalized['warnings'] as $w) {
                    $warnings[] = ['row' => $row, 'field' => $w['field'], 'message' => $w['message']];
                }
                self::tallyChange($counts, $existing, $data, ['jalan', 'kecamatan', 'kegiatan', 'panjang', 'lebar', 'kondisi']);
                $prepared[] = $data;
            } catch (HttpException $e) {
                $errMap = $e->details ?: ['baris' => $e->getMessage()];
                $this->recordRowErrors($row, $item, $errMap, $errors, $structuredErrors);
            }
        }

        $yearsTouched = array_map('intval', array_keys($yearsSeen));
        sort($yearsTouched);
        $totalProcessed = count($prepared);
        if ($dryRun) {
            return $this->dryRunPayload($counts, $totalProcessed, $yearsTouched, $warnings, $errors, $structuredErrors);
        }
        $this->throwIfInvalid($errors, $warnings, $structuredErrors);

        $this->trotoar->upsertBatch($prepared);
        AuditLog::record('impor', 'trotoar', count($yearsTouched) === 1 ? (string) $yearsTouched[0] : 'impor', null, [
            'tahun' => $yearsTouched,
            'baru' => $counts['baru'],
            'diperbarui' => $counts['diperbarui'],
            'tidak_berubah' => $counts['tidak_berubah'],
            'jumlah' => $totalProcessed,
            'peringatan' => count($warnings),
        ]);

        return ['ok' => true, 'dry_run' => false, 'processed' => $totalProcessed, 'tahun' => $yearsTouched, 'warnings' => $warnings] + $counts;
    }

    public function importRiwayat(): array
    {
        Auth::require('Admin');
        [$rows, $columns, $_bodyYear, $dryRun] = $this->payload();
        $lockedMap = array_flip($this->tahun->lockedYears());

        $candidateIds = [];
        foreach ($rows as $item) {
            if (isset($item['id']) && trim((string) $item['id']) !== '') {
                $id = ImportNormalizer::parseInteger($item['id']);
                if ($id !== null && $id > 0) {
                    $candidateIds[] = $id;
                }
            }
        }
        $existingMap = $this->riwayat->findMany($candidateIds);

        $riwayatCtrl = new RiwayatController($this->riwayat, $this->ruas, $this->jembatan, $this->trotoar, $this->tahun);
        $prepared = [];
        $errors = [];
        $structuredErrors = [];
        $warnings = [];
        $seenIds = [];
        $counts = ['baru' => 0, 'diperbarui' => 0, 'tidak_berubah' => 0];

        foreach ($rows as $index => $item) {
            $row = $this->rowNumber($item, $index);
            $id = null;
            if (isset($item['id']) && trim((string) $item['id']) !== '') {
                $id = ImportNormalizer::parseInteger($item['id'], $idWarn);
                if ($idWarn !== null) {
                    $warnings[] = ['row' => $row, 'field' => 'id', 'message' => $idWarn];
                }
                if ($id === null || $id < 1) {
                    $this->recordRowErrors($row, $item, ['id' => 'ID kegiatan harus bilangan bulat positif atau kosong.'], $errors, $structuredErrors);

                    continue;
                }
                if (isset($seenIds[$id])) {
                    $this->recordRowErrors($row, $item, ['id' => "ID kegiatan {$id} muncul lebih dari sekali dalam berkas."], $errors, $structuredErrors);

                    continue;
                }
                $seenIds[$id] = true;
            }

            try {
                $existing = $id !== null ? ($existingMap[$id] ?? null) : null;
                $merged = self::mergeOptionalColumns($item, $existing, $columns, self::RIWAYAT_OPTIONAL);
                $rowWarns = [];
                $data = $riwayatCtrl->prepare($merged, true, $rowWarns);
                foreach (array_filter([
                    $data['tahun'] ?? null,
                    $data['trotoar_tahun'] ?? null,
                    $existing['tahun'] ?? null,
                    ($existing['objek'] ?? '') === 'trotoar' ? (int) explode(':', (string) ($existing['ref'] ?? '0'))[0] : null,
                ]) as $checkYear) {
                    if (isset($lockedMap[(int) $checkYear])) {
                        throw new HttpException(423, "Data tahun {$checkYear} sedang dikunci oleh Super Admin.", [
                            'tahun' => "Data tahun {$checkYear} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun sebelum mengimpor.",
                        ]);
                    }
                }
                foreach ($rowWarns as $w) {
                    $warnings[] = ['row' => $row, 'field' => $w['field'], 'message' => $w['message']];
                }
                self::tallyChange($counts, $existing, $data, ['objek', 'ref', 'tahun', 'jenis', 'panjang', 'lokasi', 'uraian', 'sumber_dana', 'nilai', 'kontraktor', 'kondisi_sebelum', 'kondisi_sesudah']);
                $prepared[] = ['id' => $id, 'data' => $data, 'before' => $existing];
            } catch (HttpException $e) {
                $errMap = $e->details ?: ['baris' => $e->getMessage()];
                $this->recordRowErrors($row, $item, $errMap, $errors, $structuredErrors);
            }
        }

        $totalProcessed = count($prepared);
        if ($dryRun) {
            return $this->dryRunPayload($counts, $totalProcessed, [], $warnings, $errors, $structuredErrors);
        }
        $this->throwIfInvalid($errors, $warnings, $structuredErrors);

        $savedIds = $this->riwayat->upsertBatch($prepared);
        $syncedAssets = 0;
        foreach ($prepared as $i => $entry) {
            $res = $riwayatCtrl->syncImportedEntry($savedIds[$i], $entry['before'], $entry['data']);
            if ($res['updated']) {
                $syncedAssets++;
            }
        }
        AuditLog::record('impor', 'riwayat', 'impor', null, [
            'baru' => $counts['baru'],
            'diperbarui' => $counts['diperbarui'],
            'tidak_berubah' => $counts['tidak_berubah'],
            'jumlah' => $totalProcessed,
            'aset_diperbarui' => $syncedAssets,
            'peringatan' => count($warnings),
        ]);

        return ['ok' => true, 'dry_run' => false, 'processed' => $totalProcessed, 'synced_assets' => $syncedAssets, 'warnings' => $warnings] + $counts;
    }

    /**
     * Menentukan tahun tujuan untuk satu baris impor ruas/jembatan:
     * jika kolom Tahun ada dan terisi, pakai nilai baris (divalidasi terhadap tahun DB);
     * jika tidak, pakai tahun terpilih di halaman Ekspor/Impor.
     *
     * @param  list<int>  $allowedYears
     */
    public static function resolveRowYear(
        array $item,
        int $selectedYear,
        array $allowedYears,
        ?string &$warning = null,
    ): int {
        $warning = null;
        if (! array_key_exists('tahun', $item)) {
            return $selectedYear;
        }
        $raw = $item['tahun'];
        if ($raw === null || (is_string($raw) && trim($raw) === '')) {
            return $selectedYear;
        }
        $parsed = ImportNormalizer::parseInteger($raw, $warning);

        return TahunValidator::validateYear($parsed ?? $raw, $allowedYears, 'tahun');
    }

    /**
     * Aturan 13.2: kolom opsional yang tidak ada di berkas mempertahankan data lama
     * (atau nilai bawaan bila baris baru); kolom yang ada tetapi selnya kosong
     * tetap dikirim apa adanya sehingga mengosongkan nilai di database.
     *
     * @param  ?list<string>  $presentColumns  daftar kolom dari `_columns`, atau null bila tidak dikirim
     * @param  list<string>  $optionalFields  daftar kolom opsional entitas
     */
    public static function mergeOptionalColumns(
        array $item,
        ?array $existing,
        ?array $presentColumns,
        array $optionalFields,
    ): array {
        $rowColumns = $presentColumns;
        if ($rowColumns === null && isset($item['_columns']) && is_array($item['_columns'])) {
            $rowColumns = array_values(array_filter($item['_columns'], 'is_string'));
        }
        $presentSet = $rowColumns !== null ? array_flip($rowColumns) : null;

        $merged = $item;
        foreach ($optionalFields as $field) {
            $isPresent = $presentSet !== null
                ? isset($presentSet[$field])
                : array_key_exists($field, $item);

            if ($isPresent) {
                continue;
            }

            if ($existing !== null && array_key_exists($field, $existing)) {
                $merged[$field] = $existing[$field];
            } else {
                unset($merged[$field]);
            }
        }

        return $merged;
    }

    /**
     * Melengkapi tipe dan kondisi keempat komponen jembatan dari data tersimpan:
     * - kolom komponen yang tidak ada di berkas mempertahankan nilai lama
     * - teks "Sedang" mencakup kode 1 dan 2, sehingga kode 2 yang sudah tersimpan tidak turun menjadi 1
     * - teks tipe dari Formulir DD-2 yang semakna dengan kode tersimpan (mis. "Gelagar" = "G") mempertahankan kodenya
     *
     * @param  ?list<string>  $presentColumns
     */
    private static function mergeKomponenJembatan(array $item, ?array $snapshot, ?array $master, ?array $presentColumns): array
    {
        $existing = $snapshot ?? $master;
        if ($existing === null) {
            return $item;
        }
        foreach (['tipe', 'kondisi'] as $group) {
            $values = is_array($item[$group] ?? null) ? array_values($item[$group]) : [];
            foreach (self::KOMPONEN_JEMBATAN as $i => $komponen) {
                if ($presentColumns !== null && ! in_array("{$group}_{$komponen}", $presentColumns, true)) {
                    $values[$i] = $existing[$group][$i] ?? null;
                }
            }
            ksort($values);
            $item[$group] = $values;
        }
        foreach ($item['kondisi'] as $i => $value) {
            if (is_string($value) && mb_strtolower(trim($value), 'UTF-8') === 'sedang' && ($snapshot['kondisi'][$i] ?? null) === 2) {
                $item['kondisi'][$i] = 2;
            }
        }
        foreach ($item['tipe'] as $i => $value) {
            $kode = $existing['tipe'][$i] ?? null;
            $teks = is_string($kode) ? (self::TIPE_DD2[$i][$kode] ?? null) : null;
            if ($teks !== null && is_string($value) && mb_strtolower(trim($value), 'UTF-8') === $teks) {
                $item['tipe'][$i] = $kode;
            }
        }

        return $item;
    }

    /** Menghitung apakah baris berstatus baru, diperbarui, atau tidak berubah. */
    public static function tallyChange(array &$counts, ?array $existing, array $next, array $compareFields): void
    {
        if ($existing === null) {
            $counts['baru']++;

            return;
        }
        foreach ($compareFields as $f) {
            $a = $existing[$f] ?? null;
            $b = $next[$f] ?? null;
            if (is_numeric($a) && is_numeric($b)) {
                if (abs((float) $a - (float) $b) > 0.0005) {
                    $counts['diperbarui']++;

                    return;
                }
            } elseif (is_array($a) && is_array($b)) {
                if (! self::sameArray($a, $b)) {
                    $counts['diperbarui']++;

                    return;
                }
            } elseif ((string) ($a ?? '') !== (string) ($b ?? '')) {
                $counts['diperbarui']++;

                return;
            }
        }
        $counts['tidak_berubah']++;
    }

    /** Daftar angka dibandingkan dengan toleransi agar sisa galat pecahan (0.6400000000000001) tidak dihitung berubah. */
    private static function sameArray(array $a, array $b): bool
    {
        if (count($a) !== count($b)) {
            return false;
        }
        foreach ($a as $key => $value) {
            if (! array_key_exists($key, $b)) {
                return false;
            }
            $other = $b[$key];
            $same = is_numeric($value) && is_numeric($other)
                ? abs((float) $value - (float) $other) <= 0.0005
                : json_encode($value) === json_encode($other);
            if (! $same) {
                return false;
            }
        }

        return true;
    }

    /** @return array{0: list<array>, 1: ?list<string>, 2: mixed, 3: bool} */
    private function payload(): array
    {
        $body = Http::body();
        $rows = $body['rows'] ?? null;
        $maxRows = Config::importMaxRows();
        if (! is_array($rows) || ! $rows || count($rows) > $maxRows) {
            throw new HttpException(422, 'Data impor tidak valid.', ['rows' => "Impor harus berisi 1 sampai {$maxRows} baris."]);
        }
        foreach ($rows as $item) {
            if (! is_array($item)) {
                throw new HttpException(422, 'Data impor tidak valid.', ['rows' => 'Format baris tidak valid.']);
            }
        }

        $columns = null;
        if (array_key_exists('_columns', $body)) {
            if (! is_array($body['_columns'])) {
                throw new HttpException(422, 'Data impor tidak valid.', ['_columns' => 'Daftar kolom tidak valid.']);
            }
            $columns = array_values(array_filter(
                array_map(static fn ($v) => is_string($v) ? trim($v) : '', $body['_columns']),
                static fn (string $v): bool => $v !== '',
            ));
        }

        $dryRun = (request()->query()['dry_run'] ?? '') === '1' || ! empty($body['dry_run']);

        return [array_values($rows), $columns, $body['tahun'] ?? null, $dryRun];
    }

    private function rowNumber(array $item, int $index): int
    {
        $row = filter_var($item['_row'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 2]]);

        return $row === false ? $index + 2 : $row;
    }

    private function recordRowErrors(
        int $row,
        array $item,
        array $errMap,
        array &$errors,
        array &$structuredErrors,
    ): void {
        $errors[$row] = $errMap;
        foreach ($errMap as $field => $msg) {
            $rawVal = $item[$field] ?? '';
            if (is_array($rawVal)) {
                $rawVal = implode(', ', array_map('strval', $rawVal));
            }
            $structuredErrors[] = [
                'row' => $row,
                'field' => (string) $field,
                'value' => (string) $rawVal,
                'message' => (string) $msg,
            ];
        }
    }

    private function dryRunPayload(
        array $counts,
        int $totalProcessed,
        array $yearsTouched,
        array $warnings,
        array $errors,
        array $structuredErrors,
    ): array {
        return [
            'ok' => $errors === [],
            'valid' => $errors === [],
            'dry_run' => true,
            'processed' => $totalProcessed,
            'tahun' => $yearsTouched,
            'warnings' => $warnings,
            'errors' => $structuredErrors,
            'rows_errors' => $errors,
        ] + $counts;
    }

    private function throwIfInvalid(array $errors, array $warnings = [], array $structuredErrors = []): void
    {
        if ($errors) {
            $details = ['rows' => $errors, 'errors' => $structuredErrors];
            if ($warnings) {
                $details['warnings'] = $warnings;
            }
            throw new HttpException(422, 'Impor dibatalkan karena ada data yang tidak valid.', $details);
        }
    }
}
