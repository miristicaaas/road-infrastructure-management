<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;
use App\HttpException;
use App\Validation\TahunValidator;

final class TahunRepository
{
    /** @return list<int> daftar tahun inventaris terurut menurun (terbaru di depan); tahun salah ketik di luar 2000–2100 diabaikan */
    public function listYears(): array
    {
        $sql = 'SELECT DISTINCT tahun FROM (
                    SELECT tahun FROM tahun_inventaris
                    UNION SELECT DISTINCT tahun FROM ruas_tahunan
                    UNION SELECT DISTINCT tahun FROM jembatan_tahunan
                    UNION SELECT DISTINCT tahun FROM trotoar
                ) AS all_years
                WHERE tahun BETWEEN '.TahunValidator::MIN_YEAR.' AND '.TahunValidator::MAX_YEAR.'
                ORDER BY tahun DESC';
        $years = array_map('intval', Database::pdo()->query($sql)->fetchAll(\PDO::FETCH_COLUMN));

        return $years ?: [2026];
    }

    public function latestYear(): int
    {
        $years = $this->listYears();

        return $years[0] ?? 2026;
    }

    public function exists(int $year): bool
    {
        return in_array($year, $this->listYears(), true);
    }

    public function isLocked(int $year): bool
    {
        $st = Database::pdo()->prepare('SELECT terkunci FROM tahun_inventaris WHERE tahun = ?');
        $st->execute([$year]);

        return (int) $st->fetchColumn() === 1;
    }

    /** @return list<int> daftar tahun yang sedang dikunci (terurut menurun) */
    public function lockedYears(): array
    {
        $rows = Database::pdo()->query(
            'SELECT tahun FROM tahun_inventaris WHERE terkunci = 1 ORDER BY tahun DESC'
        )->fetchAll(\PDO::FETCH_COLUMN);

        return array_map('intval', $rows);
    }

    /** Melempar HTTP 423 Locked apabila data tahun terkait sedang dikunci oleh Super Admin. */
    public function assertNotLocked(int $year, string $context = 'mengubah data'): void
    {
        if ($this->isLocked($year)) {
            throw new HttpException(
                423,
                "Data tahun {$year} sedang dikunci oleh Super Admin. Buka kunci terlebih dahulu di menu Kelola Tahun untuk {$context}.",
                ['tahun' => $year, 'terkunci' => true],
            );
        }
    }

    /**
     * Mengubah status kunci satu tahun inventaris (hanya dipanggil dari endpoint Super Admin).
     *
     * @return array{tahun: int, terkunci: bool, dikunci_pada: ?string, dikunci_oleh_username: ?string}
     */
    public function setLock(int $year, bool $locked, int $actorId): array
    {
        $pdo = Database::pdo();
        if ($locked) {
            $pdo->prepare(
                'INSERT INTO tahun_inventaris (tahun, keterangan, terkunci, dikunci_pada, dikunci_oleh, created_by)
                 VALUES (?, "", 1, NOW(), ?, ?)
                 ON DUPLICATE KEY UPDATE terkunci = 1, dikunci_pada = NOW(), dikunci_oleh = VALUES(dikunci_oleh)'
            )->execute([$year, $actorId, $actorId]);
        } else {
            $pdo->prepare(
                'INSERT INTO tahun_inventaris (tahun, keterangan, terkunci, dikunci_pada, dikunci_oleh, created_by)
                 VALUES (?, "", 0, NULL, NULL, ?)
                 ON DUPLICATE KEY UPDATE terkunci = 0, dikunci_pada = NULL, dikunci_oleh = NULL'
            )->execute([$year, $actorId]);
        }

        return $this->findLockMeta($year);
    }

    /** @return array{tahun: int, terkunci: bool, dikunci_pada: ?string, dikunci_oleh_username: ?string} */
    public function findLockMeta(int $year): array
    {
        $st = Database::pdo()->prepare(
            'SELECT t.tahun, t.terkunci, t.dikunci_pada, u.username AS dikunci_oleh_username
             FROM tahun_inventaris t
             LEFT JOIN users u ON u.id = t.dikunci_oleh
             WHERE t.tahun = ?'
        );
        $st->execute([$year]);
        $row = $st->fetch();

        return [
            'tahun' => $year,
            'terkunci' => (int) ($row['terkunci'] ?? 0) === 1,
            'dikunci_pada' => $row['dikunci_pada'] ?? null,
            'dikunci_oleh_username' => $row['dikunci_oleh_username'] ?? null,
        ];
    }

    /** Daftar seluruh tahun inventaris lengkap dengan jumlah catatan per modul. */
    public function allWithStats(): array
    {
        $pdo = Database::pdo();
        $years = $this->listYears();

        $metaRows = $pdo->query(
            'SELECT t.tahun, t.keterangan, t.terkunci, t.dikunci_pada, t.created_at,
                    u.username AS created_by_username,
                    ul.username AS dikunci_oleh_username
             FROM tahun_inventaris t
             LEFT JOIN users u ON u.id = t.created_by
             LEFT JOIN users ul ON ul.id = t.dikunci_oleh'
        )->fetchAll();
        $meta = [];
        foreach ($metaRows as $r) {
            $meta[(int) $r['tahun']] = $r;
        }

        $countByYear = static function (string $table) use ($pdo): array {
            $rows = $pdo->query("SELECT tahun, COUNT(*) AS c FROM {$table} GROUP BY tahun")->fetchAll();
            $out = [];
            foreach ($rows as $r) {
                $out[(int) $r['tahun']] = (int) $r['c'];
            }

            return $out;
        };

        $ruasCounts = $countByYear('ruas_tahunan');
        $jbtCounts = $countByYear('jembatan_tahunan');
        $trotoarCounts = $countByYear('trotoar');
        $riwayatCounts = $countByYear('riwayat');
        $dokTrotoarCounts = [];
        foreach (
            $pdo->query("SELECT trotoar_tahun AS tahun, COUNT(*) AS c FROM dokumen WHERE objek = 'trotoar' AND trotoar_tahun IS NOT NULL GROUP BY trotoar_tahun")->fetchAll() as $r
        ) {
            $dokTrotoarCounts[(int) $r['tahun']] = (int) $r['c'];
        }

        return array_map(static function (int $y) use ($meta, $ruasCounts, $jbtCounts, $trotoarCounts, $riwayatCounts, $dokTrotoarCounts): array {
            $m = $meta[$y] ?? null;

            return [
                'tahun' => $y,
                'keterangan' => $m['keterangan'] ?? '',
                'terkunci' => (int) ($m['terkunci'] ?? 0) === 1,
                'dikunci_pada' => $m['dikunci_pada'] ?? null,
                'dikunci_oleh_username' => $m['dikunci_oleh_username'] ?? null,
                'created_at' => $m['created_at'] ?? null,
                'created_by_username' => $m['created_by_username'] ?? null,
                'ruas_count' => $ruasCounts[$y] ?? 0,
                'jembatan_count' => $jbtCounts[$y] ?? 0,
                'trotoar_count' => $trotoarCounts[$y] ?? 0,
                'riwayat_count' => $riwayatCounts[$y] ?? 0,
                'dokumen_trotoar_count' => $dokTrotoarCounts[$y] ?? 0,
            ];
        }, $years);
    }

    /**
     * Mendaftarkan tahun inventaris baru (kosong secara bawaan) dalam satu transaksi.
     * Penyalinan dari tahun sebelumnya hanya berjalan atas pilihan eksplisit.
     *
     * @return array{tahun: int, keterangan: string, copy_from: ?int, copied_ruas: int, copied_jembatan: int}
     */
    public function create(
        int $year,
        string $keterangan,
        int $actorId,
        ?int $copyFrom = null,
        bool $copyRuas = false,
        bool $copyJembatan = false,
    ): array {
        $pdo = Database::pdo();
        $pdo->beginTransaction();
        try {
            $existsSt = $pdo->prepare('SELECT COUNT(*) FROM tahun_inventaris WHERE tahun = ? FOR UPDATE');
            $existsSt->execute([$year]);
            if ((int) $existsSt->fetchColumn() > 0) {
                throw new HttpException(409, "Tahun inventaris {$year} sudah terdaftar.");
            }

            if ($copyFrom !== null && ! $this->exists($copyFrom)) {
                throw new HttpException(422, 'Data tidak valid.', [
                    'copy_from' => "Tahun sumber {$copyFrom} belum terdaftar.",
                ]);
            }

            $pdo->prepare(
                'INSERT INTO tahun_inventaris (tahun, keterangan, created_by) VALUES (?, ?, ?)'
            )->execute([$year, $keterangan, $actorId]);

            $copiedRuas = 0;
            if ($copyFrom !== null && $copyRuas) {
                $st = $pdo->prepare(
                    'INSERT IGNORE INTO ruas_tahunan
                     (tahun, ruas_id, panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan)
                     SELECT ?, ruas_id, panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan
                     FROM ruas_tahunan WHERE tahun = ?'
                );
                $st->execute([$year, $copyFrom]);
                $copiedRuas = $st->rowCount();
            }

            $copiedJembatan = 0;
            if ($copyFrom !== null && $copyJembatan) {
                $st = $pdo->prepare(
                    'INSERT IGNORE INTO jembatan_tahunan
                     (tahun, no, nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng)
                     SELECT ?, no, nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng
                     FROM jembatan_tahunan WHERE tahun = ?'
                );
                $st->execute([$year, $copyFrom]);
                $copiedJembatan = $st->rowCount();
            }

            $pdo->commit();

            return [
                'tahun' => $year,
                'keterangan' => $keterangan,
                'copy_from' => $copyFrom,
                'copied_ruas' => $copiedRuas,
                'copied_jembatan' => $copiedJembatan,
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Menghapus seluruh data modul terpilih pada satu tahun inventaris secara atomik:
     * - Menghapus sesuai urutan FK aman (riwayat -> dokumen trotoar opsional -> trotoar -> jembatan_tahunan -> ruas_tahunan -> tahun_inventaris opsional).
     * - Membersihkan baris master ruas/jembatan yatim yang tidak lagi dipakai tahun lain maupun relasi dokumen/pemeliharaan.
     * - Menyinkronkan ulang master ruas/jembatan ke snapshot tahun terbaru yang tersisa agar tidak tertinggal data hasil impor keliru.
     *
     * @param  list<string>  $modules  subset dari ['ruas', 'jembatan', 'trotoar', 'riwayat']
     * @return array{deleted: array<string, int|bool>, deleted_files: list<string>}
     */
    public function purgeYear(
        int $year,
        array $modules,
        bool $hapusTahun = false,
        bool $hapusDokumenTerkait = false,
    ): array {
        $pdo = Database::pdo();
        $wantRuas = in_array('ruas', $modules, true);
        $wantJbt = in_array('jembatan', $modules, true);
        $wantTrotoar = in_array('trotoar', $modules, true);
        $wantRiwayat = in_array('riwayat', $modules, true);

        $deleted = [
            'ruas' => 0,
            'jembatan' => 0,
            'trotoar' => 0,
            'riwayat' => 0,
            'dokumen' => 0,
            'master_ruas_dibersihkan' => 0,
            'master_jembatan_dibersihkan' => 0,
            'tahun_dihapus' => false,
        ];
        $deletedFiles = [];

        $pdo->beginTransaction();
        try {
            // 1. Pemeliharaan (riwayat) + kumpulkan foto dokumentasinya untuk dihapus setelah commit
            if ($wantRiwayat) {
                $fotoSt = $pdo->prepare(
                    'SELECT f.file_path FROM riwayat_foto f JOIN riwayat w ON w.id = f.riwayat_id WHERE w.tahun = ?'
                    .($wantTrotoar ? ' OR w.trotoar_tahun = ?' : '').' ORDER BY f.id'
                );
                $fotoSt->execute($wantTrotoar ? [$year, $year] : [$year]);
                array_push($deletedFiles, ...array_map('strval', $fotoSt->fetchAll(\PDO::FETCH_COLUMN)));

                if ($wantTrotoar) {
                    $st = $pdo->prepare('DELETE FROM riwayat WHERE tahun = ? OR trotoar_tahun = ?');
                    $st->execute([$year, $year]);
                } else {
                    $st = $pdo->prepare('DELETE FROM riwayat WHERE tahun = ?');
                    $st->execute([$year]);
                }
                $deleted['riwayat'] = $st->rowCount();
            }

            // 2. Trotoar (periksa relasi riwayat & dokumen terlebih dahulu)
            if ($wantTrotoar) {
                $remRiw = $pdo->prepare("SELECT COUNT(*) FROM riwayat WHERE objek = 'trotoar' AND trotoar_tahun = ?");
                $remRiw->execute([$year]);
                $remRiwCount = (int) $remRiw->fetchColumn();
                if ($remRiwCount > 0) {
                    throw new HttpException(
                        409,
                        "Trotoar tahun {$year} masih terhubung ke {$remRiwCount} catatan kegiatan. Centang juga Kegiatan agar penghapusan dapat dilanjutkan.",
                        ['trotoar' => "Masih ada {$remRiwCount} kegiatan terkait trotoar tahun {$year}."],
                    );
                }

                $dokSt = $pdo->prepare("SELECT id, file_path FROM dokumen WHERE objek = 'trotoar' AND trotoar_tahun = ?");
                $dokSt->execute([$year]);
                $dokRows = $dokSt->fetchAll();
                if ($dokRows) {
                    if (! $hapusDokumenTerkait) {
                        $cnt = count($dokRows);
                        throw new HttpException(
                            409,
                            "Trotoar tahun {$year} masih memiliki {$cnt} dokumen lampiran. Centang opsi hapus dokumen terkait atau hapus dokumen tersebut terlebih dahulu.",
                            ['dokumen' => "Masih ada {$cnt} dokumen lampiran pada trotoar tahun {$year}."],
                        );
                    }
                    foreach ($dokRows as $dr) {
                        if (! empty($dr['file_path'])) {
                            $deletedFiles[] = (string) $dr['file_path'];
                        }
                    }
                    $delDok = $pdo->prepare("DELETE FROM dokumen WHERE objek = 'trotoar' AND trotoar_tahun = ?");
                    $delDok->execute([$year]);
                    $deleted['dokumen'] = $delDok->rowCount();
                }

                $delTr = $pdo->prepare('DELETE FROM trotoar WHERE tahun = ?');
                $delTr->execute([$year]);
                $deleted['trotoar'] = $delTr->rowCount();
            }

            // 3. Jembatan tahunan + pembersihan/sinkronisasi ulang master jembatan
            if ($wantJbt) {
                $nosSt = $pdo->prepare('SELECT no FROM jembatan_tahunan WHERE tahun = ?');
                $nosSt->execute([$year]);
                $affectedNos = $nosSt->fetchAll(\PDO::FETCH_COLUMN);

                $delJbt = $pdo->prepare('DELETE FROM jembatan_tahunan WHERE tahun = ?');
                $delJbt->execute([$year]);
                $deleted['jembatan'] = $delJbt->rowCount();

                if ($affectedNos) {
                    $latestSnapSt = $pdo->prepare(
                        'SELECT nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng
                         FROM jembatan_tahunan WHERE no = ? ORDER BY tahun DESC LIMIT 1'
                    );
                    $syncMasterSt = $pdo->prepare(
                        'UPDATE jembatan SET nama = ?, ruas_id = ?, kecamatan = ?, panjang_m = ?, lebar_m = ?, bentang = ?,
                         tipe = ?, kondisi = ?, tipe_struktur = ?, sta = ?, maps_url = ?, lat = ?, lng = ? WHERE no = ?'
                    );
                    $refCheckSt = $pdo->prepare(
                        "SELECT (SELECT COUNT(*) FROM riwayat WHERE objek = 'jbt' AND jembatan_no = ?)
                              + (SELECT COUNT(*) FROM dokumen WHERE objek = 'jbt' AND jembatan_no = ?)"
                    );
                    $delMasterSt = $pdo->prepare('DELETE FROM jembatan WHERE no = ?');

                    foreach ($affectedNos as $no) {
                        $latestSnapSt->execute([$no]);
                        $snap = $latestSnapSt->fetch();
                        if ($snap) {
                            $syncMasterSt->execute([
                                $snap['nama'], $snap['ruas_id'], $snap['kecamatan'], $snap['panjang_m'],
                                $snap['lebar_m'], $snap['bentang'], $snap['tipe'], $snap['kondisi'],
                                $snap['tipe_struktur'], $snap['sta'], $snap['maps_url'], $snap['lat'], $snap['lng'],
                                $no,
                            ]);
                        } else {
                            $refCheckSt->execute([$no, $no]);
                            if ((int) $refCheckSt->fetchColumn() === 0) {
                                $delMasterSt->execute([$no]);
                                $deleted['master_jembatan_dibersihkan'] += $delMasterSt->rowCount();
                            }
                        }
                    }
                }
            }

            // 4. Ruas jalan tahunan + pembersihan/sinkronisasi ulang master ruas
            if ($wantRuas) {
                $idsSt = $pdo->prepare('SELECT ruas_id FROM ruas_tahunan WHERE tahun = ?');
                $idsSt->execute([$year]);
                $affectedIds = array_map('intval', $idsSt->fetchAll(\PDO::FETCH_COLUMN));

                $delRuas = $pdo->prepare('DELETE FROM ruas_tahunan WHERE tahun = ?');
                $delRuas->execute([$year]);
                $deleted['ruas'] = $delRuas->rowCount();

                if ($affectedIds) {
                    $latestRuasSt = $pdo->prepare(
                        'SELECT panjang_km, lebar_m, perkerasan_km, kondisi_km, lhr, keterangan
                         FROM ruas_tahunan WHERE ruas_id = ? ORDER BY tahun DESC LIMIT 1'
                    );
                    $syncRuasMasterSt = $pdo->prepare(
                        'UPDATE ruas SET panjang_km = ?, lebar_m = ?, perkerasan_km = ?, kondisi_km = ?, lhr = ?, keterangan = ? WHERE id = ?'
                    );
                    $ruasRefSt = $pdo->prepare(
                        "SELECT (SELECT COUNT(*) FROM jembatan WHERE ruas_id = ?)
                              + (SELECT COUNT(*) FROM jembatan_tahunan WHERE ruas_id = ?)
                              + (SELECT COUNT(*) FROM riwayat WHERE objek = 'ruas' AND ruas_id = ?)
                              + (SELECT COUNT(*) FROM dokumen WHERE objek = 'ruas' AND ruas_id = ?)"
                    );
                    $delRuasMasterSt = $pdo->prepare('DELETE FROM ruas WHERE id = ?');

                    foreach ($affectedIds as $ruasId) {
                        $latestRuasSt->execute([$ruasId]);
                        $snap = $latestRuasSt->fetch();
                        if ($snap) {
                            $syncRuasMasterSt->execute([
                                $snap['panjang_km'], $snap['lebar_m'], $snap['perkerasan_km'],
                                $snap['kondisi_km'], $snap['lhr'], $snap['keterangan'], $ruasId,
                            ]);
                        } else {
                            $ruasRefSt->execute([$ruasId, $ruasId, $ruasId, $ruasId]);
                            if ((int) $ruasRefSt->fetchColumn() === 0) {
                                $delRuasMasterSt->execute([$ruasId]);
                                $deleted['master_ruas_dibersihkan'] += $delRuasMasterSt->rowCount();
                            }
                        }
                    }
                }
            }

            // 5. Opsional: hapus tahun dari daftar tahun_inventaris bila sudah benar-benar kosong
            if ($hapusTahun) {
                $remSt = $pdo->prepare(
                    'SELECT (SELECT COUNT(*) FROM ruas_tahunan WHERE tahun = ?)
                          + (SELECT COUNT(*) FROM jembatan_tahunan WHERE tahun = ?)
                          + (SELECT COUNT(*) FROM trotoar WHERE tahun = ?)'
                );
                $remSt->execute([$year, $year, $year]);
                if ((int) $remSt->fetchColumn() > 0) {
                    throw new HttpException(
                        409,
                        "Tahun {$year} tidak dapat dihapus dari daftar karena masih memiliki data pada modul yang tidak dipilih.",
                        ['hapus_tahun' => "Pilih seluruh modul yang berisi data pada tahun {$year} untuk menghapus tahun ini."],
                    );
                }
                $delYear = $pdo->prepare('DELETE FROM tahun_inventaris WHERE tahun = ?');
                $delYear->execute([$year]);
                $deleted['tahun_dihapus'] = true;
            }

            $pdo->commit();

            return ['deleted' => $deleted, 'deleted_files' => $deletedFiles];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }
}
