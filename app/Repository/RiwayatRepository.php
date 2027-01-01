<?php

declare(strict_types=1);

namespace App\Repository;

use App\Database;

final class RiwayatRepository
{
    private const SELECT = 'SELECT w.id, w.objek, w.ruas_id, w.jembatan_no, w.tahun, w.jenis, w.panjang_km AS panjang,
        w.trotoar_tahun, w.trotoar_no, w.lokasi, w.uraian, w.sumber_dana, w.nilai, w.kontraktor,
        w.kondisi_sebelum, w.kondisi_sesudah, w.efek_kondisi, w.mode_foto,
        COALESCE(r.nama, j.nama, t.jalan) AS objek_nama, COALESCE(r.kecamatan, j.kecamatan, t.kecamatan) AS kecamatan,
        (SELECT COUNT(*) FROM dokumen d WHERE d.riwayat_id = w.id) AS jumlah_dokumen
        FROM riwayat w
        LEFT JOIN ruas r ON r.id = w.ruas_id
        LEFT JOIN jembatan j ON j.no = w.jembatan_no
        LEFT JOIN trotoar t ON t.tahun = w.trotoar_tahun AND t.no = w.trotoar_no';

    /** @param array{objek?: string, ref?: string, tahun?: int|string, kecamatan?: string, jenis?: string, q?: string, has_foto?: bool|string} $filter */
    public function all(array $filter = []): array
    {
        $where = [];
        $args = [];
        if (! empty($filter['objek'])) {
            $where[] = 'w.objek = ?';
            $args[] = $filter['objek'];
            if (isset($filter['ref']) && $filter['ref'] !== '') {
                if ($filter['objek'] === 'ruas') {
                    $where[] = 'w.ruas_id = ?';
                    $args[] = $filter['ref'];
                } elseif ($filter['objek'] === 'jbt') {
                    $where[] = 'w.jembatan_no = ?';
                    $args[] = $filter['ref'];
                } else {
                    [$year, $no] = array_pad(explode(':', $filter['ref'], 2), 2, '');
                    $where[] = 'w.trotoar_tahun = ? AND w.trotoar_no = ?';
                    array_push($args, $year, $no);
                }
            }
        }
        if (isset($filter['tahun']) && $filter['tahun'] !== '' && ctype_digit((string) $filter['tahun'])) {
            $where[] = 'w.tahun = ?';
            $args[] = (int) $filter['tahun'];
        }
        if (! empty($filter['kecamatan'])) {
            $where[] = 'COALESCE(r.kecamatan, j.kecamatan, t.kecamatan) = ?';
            $args[] = (string) $filter['kecamatan'];
        }
        if (! empty($filter['jenis'])) {
            $where[] = 'w.jenis = ?';
            $args[] = (string) $filter['jenis'];
        }
        if (! empty($filter['q'])) {
            $like = '%'.trim((string) $filter['q']).'%';
            $where[] = '(COALESCE(r.nama, j.nama, t.jalan) LIKE ? OR w.jenis LIKE ? OR w.lokasi LIKE ? OR w.uraian LIKE ? OR COALESCE(r.kecamatan, j.kecamatan, t.kecamatan) LIKE ? OR w.kontraktor LIKE ?)';
            array_push($args, $like, $like, $like, $like, $like, $like);
        }
        if (! empty($filter['has_foto']) && $filter['has_foto'] !== '0' && $filter['has_foto'] !== 'false') {
            $where[] = 'EXISTS (SELECT 1 FROM riwayat_foto f WHERE f.riwayat_id = w.id)';
        }
        $sql = self::SELECT.($where ? ' WHERE '.implode(' AND ', $where) : '').' ORDER BY w.tahun DESC, objek_nama, w.id DESC';
        $st = Database::pdo()->prepare($sql);
        $st->execute($args);

        return self::hydrateAll($st->fetchAll());
    }

    public function find(int $id): ?array
    {
        $st = Database::pdo()->prepare(self::SELECT.' WHERE w.id = ?');
        $st->execute([$id]);
        $row = $st->fetch();

        return $row ? self::hydrateAll([$row])[0] : null;
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array>
     */
    public function findMany(array $ids): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids), static fn (int $id): bool => $id > 0)));
        if (! $ids) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $st = Database::pdo()->prepare(self::SELECT." WHERE w.id IN ({$placeholders})");
        $st->execute($ids);
        $map = [];
        foreach (self::hydrateAll($st->fetchAll()) as $hydrated) {
            $map[$hydrated['id']] = $hydrated;
        }

        return $map;
    }

    public function create(array $d, string $modeFoto): int
    {
        Database::pdo()->prepare(
            'INSERT INTO riwayat (objek, ruas_id, jembatan_no, trotoar_tahun, trotoar_no, tahun, jenis, panjang_km, lokasi, uraian, sumber_dana, nilai, kontraktor, kondisi_sebelum, kondisi_sesudah, mode_foto)
             VALUES (:objek, :ruas_id, :jembatan_no, :trotoar_tahun, :trotoar_no, :tahun, :jenis, :panjang, :lokasi, :uraian, :sumber_dana, :nilai, :kontraktor, :kondisi_sebelum, :kondisi_sesudah, :mode_foto)'
        )->execute(self::params($d) + [':mode_foto' => $modeFoto]);

        return (int) Database::pdo()->lastInsertId();
    }

    /**
     * @param  list<array{id: ?int, data: array}>  $items
     * @return list<int> id kegiatan sesuai urutan $items
     */
    public function upsertBatch(array $items): array
    {
        $pdo = Database::pdo();
        $insert = $pdo->prepare(
            'INSERT INTO riwayat
             (id, objek, ruas_id, jembatan_no, trotoar_tahun, trotoar_no, tahun, jenis, panjang_km, lokasi, uraian, sumber_dana, nilai, kontraktor, kondisi_sebelum, kondisi_sesudah)
             VALUES (:id, :objek, :ruas_id, :jembatan_no, :trotoar_tahun, :trotoar_no, :tahun, :jenis, :panjang, :lokasi, :uraian, :sumber_dana, :nilai, :kontraktor, :kondisi_sebelum, :kondisi_sesudah)
             ON DUPLICATE KEY UPDATE objek = VALUES(objek), ruas_id = VALUES(ruas_id), jembatan_no = VALUES(jembatan_no),
             trotoar_tahun = VALUES(trotoar_tahun), trotoar_no = VALUES(trotoar_no),
             tahun = VALUES(tahun), jenis = VALUES(jenis), panjang_km = VALUES(panjang_km), lokasi = VALUES(lokasi),
             uraian = VALUES(uraian), sumber_dana = VALUES(sumber_dana), nilai = VALUES(nilai), kontraktor = VALUES(kontraktor),
             kondisi_sebelum = VALUES(kondisi_sebelum), kondisi_sesudah = VALUES(kondisi_sesudah)'
        );
        $ids = [];
        $pdo->beginTransaction();
        try {
            foreach ($items as $item) {
                $insert->execute([':id' => $item['id']] + self::params($item['data']));
                $ids[] = $item['id'] ?? (int) $pdo->lastInsertId();
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        return $ids;
    }

    /**
     * Memperbarui catatan beserta daftar fotonya dalam satu transaksi.
     *
     * @param  list<array{id: int, kategori: string, keterangan: string}>  $ubahFoto
     * @param  list<int>  $hapusFoto
     * @return list<string> berkas foto yang sudah tidak dipakai dan boleh dihapus dari penyimpanan
     */
    public function update(int $id, array $d, string $modeFoto, array $ubahFoto = [], array $hapusFoto = []): array
    {
        $pdo = Database::pdo();
        $deletedFiles = [];
        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'UPDATE riwayat SET objek = :objek, ruas_id = :ruas_id, jembatan_no = :jembatan_no,
                 trotoar_tahun = :trotoar_tahun, trotoar_no = :trotoar_no, tahun = :tahun, jenis = :jenis,
                 panjang_km = :panjang, lokasi = :lokasi, uraian = :uraian, sumber_dana = :sumber_dana, nilai = :nilai,
                 kontraktor = :kontraktor, kondisi_sebelum = :kondisi_sebelum, kondisi_sesudah = :kondisi_sesudah,
                 mode_foto = :mode_foto WHERE id = :id'
            )->execute([':id' => $id, ':mode_foto' => $modeFoto] + self::params($d));

            $hapus = $pdo->prepare('DELETE FROM riwayat_foto WHERE id = ? AND riwayat_id = ?');
            foreach ($hapusFoto as $fotoId) {
                $path = $this->fotoPath($id, $fotoId);
                if ($path !== null) {
                    $hapus->execute([$fotoId, $id]);
                    $deletedFiles[] = $path;
                }
            }
            $ubah = $pdo->prepare('UPDATE riwayat_foto SET kategori = ?, keterangan = ? WHERE id = ? AND riwayat_id = ?');
            foreach ($ubahFoto as $foto) {
                $ubah->execute([$foto['kategori'], $foto['keterangan'], $foto['id'], $id]);
            }
            if ($modeFoto === 'lampiran') {
                $pdo->prepare("UPDATE riwayat_foto SET kategori = 'lampiran' WHERE riwayat_id = ?")->execute([$id]);
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        return $deletedFiles;
    }

    /**
     * Perubahan kondisi aset yang dibuat kegiatan: null bila tidak tercatat (kegiatan sebelum migration 012),
     * array kosong bila kegiatan tidak mengubah kondisi aset.
     *
     * @return ?array{objek?: string, kunci?: string, tahun?: int, sebelum?: array, sesudah?: array, komponen?: ?list<int>}
     */
    public function efekKondisi(int $id): ?array
    {
        $st = Database::pdo()->prepare('SELECT efek_kondisi FROM riwayat WHERE id = ?');
        $st->execute([$id]);

        return self::bacaEfek($st->fetchColumn());
    }

    public function simpanEfekKondisi(int $id, array $efek): void
    {
        Database::pdo()->prepare('UPDATE riwayat SET efek_kondisi = ? WHERE id = ?')
            ->execute([json_encode((object) $efek, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), $id]);
    }

    private static function bacaEfek(mixed $json): ?array
    {
        $efek = is_string($json) ? json_decode($json, true) : null;

        return is_array($efek) ? $efek : null;
    }

    public function delete(int $id): bool
    {
        $st = Database::pdo()->prepare('DELETE FROM riwayat WHERE id = ?');
        $st->execute([$id]);

        return $st->rowCount() > 0;
    }

    public function addFoto(int $riwayatId, string $kategori, string $filePath, string $keterangan = ''): int
    {
        Database::pdo()->prepare(
            'INSERT INTO riwayat_foto (riwayat_id, kategori, file_path, keterangan) VALUES (?, ?, ?, ?)'
        )->execute([$riwayatId, $kategori, $filePath, $keterangan]);

        return (int) Database::pdo()->lastInsertId();
    }

    public function fotoPath(int $riwayatId, int $fotoId): ?string
    {
        $st = Database::pdo()->prepare('SELECT file_path FROM riwayat_foto WHERE id = ? AND riwayat_id = ?');
        $st->execute([$fotoId, $riwayatId]);
        $path = $st->fetchColumn();

        return $path === false ? null : (string) $path;
    }

    /** @return list<string> seluruh berkas foto milik satu kegiatan */
    public function fotoPaths(int $riwayatId): array
    {
        $st = Database::pdo()->prepare('SELECT file_path FROM riwayat_foto WHERE riwayat_id = ? ORDER BY id');
        $st->execute([$riwayatId]);

        return array_map('strval', $st->fetchAll(\PDO::FETCH_COLUMN));
    }

    /** Daftar dokumen lampiran yang ditautkan langsung ke satu catatan pemeliharaan. */
    public function linkedDocuments(int $riwayatId): array
    {
        $st = Database::pdo()->prepare(
            'SELECT id, kategori, judul, nomor, tanggal, url, file_nama, file_tipe, file_ukuran, keterangan
             FROM dokumen WHERE riwayat_id = ? ORDER BY tanggal DESC, id DESC'
        );
        $st->execute([$riwayatId]);

        return $st->fetchAll();
    }

    private static function params(array $d): array
    {
        return [
            ':objek' => $d['objek'], ':ruas_id' => $d['ruas_id'], ':jembatan_no' => $d['jembatan_no'],
            ':trotoar_tahun' => $d['trotoar_tahun'], ':trotoar_no' => $d['trotoar_no'],
            ':tahun' => $d['tahun'], ':jenis' => $d['jenis'], ':panjang' => $d['panjang'],
            ':lokasi' => $d['lokasi'], ':uraian' => $d['uraian'], ':sumber_dana' => $d['sumber_dana'],
            ':nilai' => $d['nilai'], ':kontraktor' => $d['kontraktor'],
            ':kondisi_sebelum' => $d['kondisi_sebelum'], ':kondisi_sesudah' => $d['kondisi_sesudah'],
        ];
    }

    /** Melengkapi baris riwayat dengan daftar fotonya tanpa kueri per baris. */
    private static function hydrateAll(array $rows): array
    {
        $fotos = [];
        foreach (array_chunk(array_map(static fn (array $r): int => (int) $r['id'], $rows), 500) as $ids) {
            $st = Database::pdo()->prepare(
                'SELECT id, riwayat_id, kategori, keterangan FROM riwayat_foto
                 WHERE riwayat_id IN ('.implode(',', array_fill(0, count($ids), '?')).') ORDER BY id'
            );
            $st->execute($ids);
            foreach ($st->fetchAll() as $f) {
                $riwayatId = (int) $f['riwayat_id'];
                $fotos[$riwayatId][] = [
                    'id' => (int) $f['id'],
                    'kategori' => $f['kategori'],
                    'keterangan' => $f['keterangan'],
                    'url' => "/api/riwayat/{$riwayatId}/foto/{$f['id']}",
                ];
            }
        }

        return array_map(static fn (array $r): array => self::hydrate($r, $fotos[(int) $r['id']] ?? []), $rows);
    }

    private static function hydrate(array $r, array $fotos): array
    {
        $id = (int) $r['id'];
        $ref = match ($r['objek']) {
            'ruas' => (int) $r['ruas_id'],
            'jbt' => $r['jembatan_no'],
            default => (int) $r['trotoar_tahun'].':'.(int) $r['trotoar_no'],
        };

        return [
            'id' => $id, 'objek' => $r['objek'],
            'ref' => $ref,
            'objek_nama' => $r['objek_nama'], 'kecamatan' => $r['kecamatan'],
            'tahun' => (int) $r['tahun'], 'jenis' => $r['jenis'], 'panjang' => (float) $r['panjang'],
            'lokasi' => $r['lokasi'], 'uraian' => $r['uraian'], 'sumber_dana' => $r['sumber_dana'],
            'nilai' => (int) $r['nilai'], 'kontraktor' => $r['kontraktor'], 'jumlah_dokumen' => (int) $r['jumlah_dokumen'],
            'kondisi_sebelum' => $r['kondisi_sebelum'] === null ? null : (int) $r['kondisi_sebelum'],
            'kondisi_sesudah' => $r['kondisi_sesudah'] === null ? null : (int) $r['kondisi_sesudah'],
            'komponen_target' => self::bacaEfek($r['efek_kondisi'])['komponen'] ?? [],
            'mode_foto' => $r['mode_foto'],
            'foto' => $fotos,
        ];
    }
}
