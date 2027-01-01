<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use App\Database;
use App\HttpException;
use App\Repository\TahunRepository;
use Tests\TestCase;

final class PurgeYearTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $pdo = Database::pdo();
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('CREATE TABLE tahun_inventaris (tahun INTEGER PRIMARY KEY, keterangan TEXT NOT NULL DEFAULT "", terkunci INTEGER NOT NULL DEFAULT 0, dikunci_pada TEXT NULL, dikunci_oleh INTEGER NULL, created_by INTEGER NULL, created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL)');
        $pdo->exec('CREATE TABLE ruas (id INTEGER PRIMARY KEY, nama TEXT NOT NULL, kecamatan TEXT NOT NULL, akses TEXT NOT NULL DEFAULT "K", panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE ruas_tahunan (tahun INTEGER NOT NULL, ruas_id INTEGER NOT NULL, panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, PRIMARY KEY (tahun, ruas_id), FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE CASCADE)');
        $pdo->exec('CREATE TABLE jembatan (no TEXT PRIMARY KEY, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL, FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE RESTRICT)');
        $pdo->exec('CREATE TABLE jembatan_tahunan (tahun INTEGER NOT NULL, no TEXT NOT NULL, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL, PRIMARY KEY (tahun, no), FOREIGN KEY (no) REFERENCES jembatan(no) ON DELETE CASCADE, FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE RESTRICT)');
        $pdo->exec('CREATE TABLE trotoar (tahun INTEGER NOT NULL, no INTEGER NOT NULL, jalan TEXT NOT NULL, kecamatan TEXT NOT NULL, kegiatan TEXT NOT NULL, nilai INTEGER NULL, pelaksana TEXT NOT NULL DEFAULT "", panjang_m REAL NULL, lebar TEXT NOT NULL DEFAULT "", kondisi INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE riwayat (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, tahun INTEGER NOT NULL, jenis TEXT NOT NULL, panjang_km REAL NOT NULL DEFAULT 0, lokasi TEXT NOT NULL DEFAULT "", uraian TEXT NOT NULL DEFAULT "", sumber_dana TEXT NOT NULL DEFAULT "", nilai INTEGER NOT NULL DEFAULT 0, kontraktor TEXT NOT NULL DEFAULT "", kondisi_sebelum INTEGER NULL, kondisi_sesudah INTEGER NULL, efek_kondisi TEXT NULL, mode_foto TEXT NOT NULL DEFAULT "sebelum_sesudah", FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE RESTRICT, FOREIGN KEY (jembatan_no) REFERENCES jembatan(no) ON DELETE RESTRICT, FOREIGN KEY (trotoar_tahun, trotoar_no) REFERENCES trotoar(tahun, no) ON DELETE RESTRICT)');
        $pdo->exec('CREATE TABLE riwayat_foto (id INTEGER PRIMARY KEY AUTOINCREMENT, riwayat_id INTEGER NOT NULL, kategori TEXT NOT NULL DEFAULT "lampiran", file_path TEXT NOT NULL UNIQUE, keterangan TEXT NOT NULL DEFAULT "", created_at TEXT NULL, FOREIGN KEY (riwayat_id) REFERENCES riwayat(id) ON DELETE CASCADE)');
        $pdo->exec('CREATE TABLE dokumen (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, riwayat_id INTEGER NULL, kategori TEXT NOT NULL, judul TEXT NOT NULL, file_path TEXT NULL, FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE RESTRICT, FOREIGN KEY (jembatan_no) REFERENCES jembatan(no) ON DELETE RESTRICT, FOREIGN KEY (trotoar_tahun, trotoar_no) REFERENCES trotoar(tahun, no) ON DELETE RESTRICT, FOREIGN KEY (riwayat_id) REFERENCES riwayat(id) ON DELETE SET NULL)');

        // Seed 2026 (valid baseline) dan 2028 (salah impor)
        $pdo->exec("INSERT INTO tahun_inventaris (tahun, keterangan, terkunci) VALUES (2026, 'Baseline', 1), (2028, 'Salah impor', 0)");
        // Ruas 11 ada di 2026 (1.0 km) dan tertimpa salah impor di 2028 (9.9 km); Ruas 99 hanya ada di 2028 (yatim saat 2028 dihapus)
        $pdo->exec("INSERT INTO ruas VALUES (11, 'Jl. Diponegoro', 'Contoh Kota', 'N', 9.9, 14, '[9.9,0,0,0,0]', '[9.9,0,0,0]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO ruas VALUES (99, 'Jl. Salah Impor', 'Contoh Kota', 'K', 2.0, 6, '[2,0,0,0,0]', '[2,0,0,0]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO ruas_tahunan VALUES (2026, 11, 1.0, 14, '[1,0,0,0,0]', '[1,0,0,0]', '1000', 'Asli 2026')");
        $pdo->exec("INSERT INTO ruas_tahunan VALUES (2028, 11, 9.9, 14, '[9.9,0,0,0,0]', '[9.9,0,0,0]', '', 'Salah 2028')");
        $pdo->exec("INSERT INTO ruas_tahunan VALUES (2028, 99, 2.0, 6, '[2,0,0,0,0]', '[2,0,0,0]', '', '')");

        // Jembatan ada di 2026 & 2028 + jembatan khusus 2028 (yatim)
        $pdo->exec("INSERT INTO jembatan VALUES ('99.99.011.001', 'Jbt Salah 2028', 11, 'Contoh Kota', 99, 7, 1, '[\"G\",\"A\",\"T\",\"TA\"]', '[4,4,4,4]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO jembatan VALUES ('99.99.099.001', 'Jbt Yatim 2028', 99, 'Contoh Kota', 10, 5, 1, '[\"G\",\"A\",\"T\",\"TA\"]', '[0,0,0,0]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO jembatan_tahunan VALUES (2026, '99.99.011.001', 'Jbt Asli 2026', 11, 'Contoh Kota', 20, 7, 1, '[\"G\",\"A\",\"T\",\"TA\"]', '[0,0,0,0]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO jembatan_tahunan VALUES (2028, '99.99.011.001', 'Jbt Salah 2028', 11, 'Contoh Kota', 99, 7, 1, '[\"G\",\"A\",\"T\",\"TA\"]', '[4,4,4,4]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO jembatan_tahunan VALUES (2028, '99.99.099.001', 'Jbt Yatim 2028', 99, 'Contoh Kota', 10, 5, 1, '[\"G\",\"A\",\"T\",\"TA\"]', '[0,0,0,0]', '', '', '', NULL, NULL)");

        // Trotoar + pemeliharaan (dengan foto) + dokumen di 2028
        $pdo->exec("INSERT INTO trotoar VALUES (2028, 1, 'Jl. Uji', 'Contoh Kota', 'Salah impor', 0, '', 50, '2 m', 0)");
        $pdo->exec("INSERT INTO riwayat (objek, trotoar_tahun, trotoar_no, tahun, jenis) VALUES ('trotoar', 2028, 1, 2028, 'Perbaikan')");
        $pdo->exec("INSERT INTO riwayat_foto (riwayat_id, kategori, file_path) VALUES (1, 'lampiran', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg')");
        $pdo->exec("INSERT INTO dokumen (objek, trotoar_tahun, trotoar_no, kategori, judul, file_path) VALUES ('trotoar', 2028, 1, 'Foto Dokumentasi', 'Lampiran', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf')");
    }

    protected function tearDown(): void
    {
        Auth::setUserLoader(null);
        parent::tearDown();
    }

    public function test_purge_year_blocks_locked_year_via_http(): void
    {
        Auth::setUserLoader(static fn (int $id): ?array => $id === 1
            ? ['id' => 1, 'username' => 'superadmin', 'full_name' => 'Super', 'role' => 'Super Admin', 'is_active' => 1, 'password_version' => 1, 'must_change_password' => 0]
            : null);

        $session = [
            'user' => ['id' => 1, 'username' => 'superadmin', 'full_name' => 'Super', 'role' => 'Super Admin', 'must_change_password' => false],
            'password_version' => 1,
            'last_activity' => time(),
        ];

        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/tahun/2026/hapus-data', [
                'confirm_tahun' => 2026,
                'modules' => ['ruas', 'jembatan', 'trotoar', 'riwayat'],
            ]);

        $res->assertStatus(423);
    }

    public function test_purge_trotoar_requires_riwayat_and_dokumen_confirmation(): void
    {
        $repo = new TahunRepository;

        // Hapus trotoar tanpa riwayat harus ditolak 409
        try {
            $repo->purgeYear(2028, ['trotoar'], false, false);
            $this->fail('Harus ditolak 409 karena masih ada pemeliharaan terkait trotoar.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->status);
        }

        // Hapus trotoar + riwayat tanpa hapus_dokumen_terkait harus ditolak 409
        try {
            $repo->purgeYear(2028, ['trotoar', 'riwayat'], false, false);
            $this->fail('Harus ditolak 409 karena masih ada dokumen lampiran trotoar.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->status);
        }
    }

    public function test_purge_entire_year_cleans_orphans_and_resyncs_master_to_2026(): void
    {
        $repo = new TahunRepository;
        $res = $repo->purgeYear(2028, ['ruas', 'jembatan', 'trotoar', 'riwayat'], false, true);

        $this->assertSame(2, $res['deleted']['ruas']);
        $this->assertSame(2, $res['deleted']['jembatan']);
        $this->assertSame(1, $res['deleted']['trotoar']);
        $this->assertSame(1, $res['deleted']['riwayat']);
        $this->assertSame(1, $res['deleted']['dokumen']);
        $this->assertSame(1, $res['deleted']['master_ruas_dibersihkan']);
        $this->assertSame(1, $res['deleted']['master_jembatan_dibersihkan']);
        $this->assertFalse($res['deleted']['tahun_dihapus']);
        $this->assertSame(['bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf'], $res['deleted_files']);

        $pdo = Database::pdo();
        // Data 2026 tetap utuh, master ruas 11 & jembatan 99.99.011.001 kembali ke nilai 2026!
        $ruas11 = $pdo->query('SELECT panjang_km, keterangan FROM ruas WHERE id = 11')->fetch();
        $this->assertEquals(1.0, (float) $ruas11['panjang_km']);
        $this->assertSame('Asli 2026', $ruas11['keterangan']);

        $jbt011 = $pdo->query("SELECT nama, panjang_m FROM jembatan WHERE no = '99.99.011.001'")->fetch();
        $this->assertSame('Jbt Asli 2026', $jbt011['nama']);
        $this->assertEquals(20.0, (float) $jbt011['panjang_m']);

        // Master yatim dari 2028 sudah dibersihkan
        $this->assertSame(0, (int) $pdo->query('SELECT COUNT(*) FROM ruas WHERE id = 99')->fetchColumn());
        $this->assertSame(0, (int) $pdo->query("SELECT COUNT(*) FROM jembatan WHERE no = '99.99.099.001'")->fetchColumn());
        // Tahun 2028 tetap terdaftar (siap impor ulang)
        $this->assertSame(1, (int) $pdo->query('SELECT COUNT(*) FROM tahun_inventaris WHERE tahun = 2028')->fetchColumn());
    }

    public function test_purge_with_hapus_tahun_removes_year_when_empty_and_blocks_if_partial(): void
    {
        $repo = new TahunRepository;

        // Hapus ruas saja + hapus_tahun = true harus ditolak 409 karena jembatan & trotoar 2028 masih ada
        try {
            $repo->purgeYear(2028, ['ruas'], true, false);
            $this->fail('Harus ditolak 409 karena masih ada data modul lain pada tahun 2028.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->status);
        }

        // Hapus semua modul + hapus_tahun = true berhasil menghapus baris 2028 di tahun_inventaris
        $res = $repo->purgeYear(2028, ['ruas', 'jembatan', 'trotoar', 'riwayat'], true, true);
        $this->assertTrue($res['deleted']['tahun_dihapus']);
        $this->assertSame(0, (int) Database::pdo()->query('SELECT COUNT(*) FROM tahun_inventaris WHERE tahun = 2028')->fetchColumn());
        $this->assertSame(1, (int) Database::pdo()->query('SELECT COUNT(*) FROM tahun_inventaris WHERE tahun = 2026')->fetchColumn());
    }
}
