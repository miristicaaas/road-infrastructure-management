<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use App\Database;
use Tests\TestCase;

final class TrotoarTemplateImportTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $pdo = Database::pdo();
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('CREATE TABLE tahun_inventaris (tahun INTEGER PRIMARY KEY, keterangan TEXT NOT NULL DEFAULT "", terkunci INTEGER NOT NULL DEFAULT 0, dikunci_pada TEXT NULL, dikunci_oleh INTEGER NULL, created_by INTEGER NULL, created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NULL, username TEXT NOT NULL DEFAULT "", role TEXT NULL, aksi TEXT NOT NULL, entitas TEXT NOT NULL, kunci TEXT NOT NULL, hasil TEXT NOT NULL DEFAULT "berhasil", sebelum TEXT NULL, sesudah TEXT NULL, ip TEXT NOT NULL DEFAULT "", created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE ruas (id INTEGER PRIMARY KEY, nama TEXT NOT NULL, kecamatan TEXT NOT NULL, akses TEXT NOT NULL DEFAULT "K", panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE ruas_tahunan (tahun INTEGER NOT NULL, ruas_id INTEGER NOT NULL, panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, PRIMARY KEY (tahun, ruas_id))');
        $pdo->exec('CREATE TABLE jembatan (no TEXT PRIMARY KEY, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE jembatan_tahunan (tahun INTEGER NOT NULL, no TEXT NOT NULL, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE trotoar (tahun INTEGER NOT NULL, no INTEGER NOT NULL, jalan TEXT NOT NULL, kecamatan TEXT NOT NULL, kegiatan TEXT NOT NULL, nilai INTEGER NULL, pelaksana TEXT NOT NULL DEFAULT "", panjang_m REAL NULL, lebar TEXT NOT NULL DEFAULT "", kondisi INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE riwayat (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, tahun INTEGER NOT NULL, jenis TEXT NOT NULL, panjang_km REAL NOT NULL DEFAULT 0, lokasi TEXT NOT NULL DEFAULT "", uraian TEXT NOT NULL DEFAULT "", sumber_dana TEXT NOT NULL DEFAULT "", nilai INTEGER NOT NULL DEFAULT 0, kontraktor TEXT NOT NULL DEFAULT "", kondisi_sebelum INTEGER NULL, kondisi_sesudah INTEGER NULL, efek_kondisi TEXT NULL, mode_foto TEXT NOT NULL DEFAULT "sebelum_sesudah")');
        $pdo->exec('CREATE TABLE riwayat_foto (id INTEGER PRIMARY KEY AUTOINCREMENT, riwayat_id INTEGER NOT NULL, kategori TEXT NOT NULL DEFAULT "lampiran", file_path TEXT NOT NULL UNIQUE, keterangan TEXT NOT NULL DEFAULT "", created_at TEXT NULL, FOREIGN KEY (riwayat_id) REFERENCES riwayat(id) ON DELETE CASCADE)');

        $pdo->exec("INSERT INTO tahun_inventaris (tahun, keterangan, terkunci) VALUES (2025, 'TA 2025', 0), (2026, 'TA 2026', 0)");

        Auth::setUserLoader(static fn (int $id): ?array => $id === 1
            ? ['id' => 1, 'username' => 'admin', 'full_name' => 'Admin Bina Marga', 'role' => 'Admin', 'is_active' => 1, 'password_version' => 1, 'must_change_password' => 0]
            : null);
    }

    protected function tearDown(): void
    {
        Auth::setUserLoader(null);
        parent::tearDown();
    }

    private function adminSession(): array
    {
        return [
            'user' => ['id' => 1, 'username' => 'admin', 'full_name' => 'Admin Bina Marga', 'role' => 'Admin', 'must_change_password' => false],
            'password_version' => 1,
            'last_activity' => time(),
        ];
    }

    public function test_dry_run_imports_rekap_kegiatan_multi_year_without_contract_fields(): void
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $rows = [
            ['_row' => 6, 'tahun' => '2025', 'no' => '1', 'kegiatan' => 'Pembangunan Trotoar Jl. Letjend MT. Haryono - Anggrek Kec. Contoh Selatan (Lanjutan)', 'nilai' => '1000000000', 'pelaksana' => 'CV. CONTOH SATU', 'panjang' => '470', 'lebar' => '3,50 - 6,00'],
            ['_row' => 7, 'tahun' => '2025', 'no' => '2', 'kegiatan' => 'Pembangunan Trotoar Jl. Teuku Umar Kec. Contoh Kota (Lanjutan)', 'nilai' => '2000000000', 'pelaksana' => 'CV. CONTOH DUA', 'panjang' => '343', 'lebar' => '3,50 - 6,00'],
            ['_row' => 8, 'tahun' => '2025', 'no' => '3', 'kegiatan' => 'Pembangunan Trotoar Jl. Melati Raya II Kec. Contoh Tenggara (APBD-P)', 'panjang' => '132', 'lebar' => '2,70 - 3,15'],
            ['_row' => 14, 'tahun' => '2026', 'no' => '1', 'kegiatan' => 'Pembangunan Trotoar Jl. Gajah Mada Kec. Contoh Selatan (Lanjutan)', 'panjang' => '65.4', 'lebar' => '13.5'],
            ['_row' => 15, 'tahun' => '2026', 'no' => '2', 'kegiatan' => 'Pembangunan Trotoar Jl. Jenderal Ahmad Yani Kec. Contoh Selatan (Lanjutan)', 'panjang' => '497.3', 'lebar' => '6 m , 7,5 m, 6,5 dan 8,6'],
            ['_row' => 16, 'tahun' => '2026', 'no' => '3', 'kegiatan' => 'Pembangunan Trotoar Jl. Letjend MT. Haryono Kec. Contoh Selatan (Lanjutan)', 'panjang' => '323.9', 'lebar' => '7 dan 6'],
            ['_row' => 17, 'tahun' => '2026', 'no' => '4', 'kegiatan' => 'Pembangunan Trotoar Jl. Sutan Syahrir Kec. Contoh Kota', 'panjang' => '115', 'lebar' => '4.9'],
            ['_row' => 18, 'tahun' => '2026', 'no' => '5', 'kegiatan' => 'Pembangunan Trotoar Jl. Melati Raya II (APBD-P) Lanjutan Kec. Contoh Tenggara', 'panjang' => null, 'lebar' => ''],
        ];

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/trotoar?dry_run=1', [
                'columns' => ['tahun', 'no', 'kegiatan', 'panjang', 'lebar'],
                'rows' => $rows,
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('baru', 8)
            ->assertJsonPath('errors', [])
            ->assertJsonPath('tahun', [2025, 2026]);
    }

    public function test_dry_run_ignores_invalid_nilai_and_rejects_missing_kecamatan(): void
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        // Meskipun kolom nilai berisi teks tak valid, impor tetap mengabaikannya karena nilai kontrak tidak dimasukkan.
        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/trotoar?dry_run=1', [
                'columns' => ['tahun', 'no', 'kegiatan', 'panjang', 'lebar'],
                'rows' => [
                    [
                        '_row' => 6,
                        'tahun' => '2026',
                        'no' => '1',
                        'kegiatan' => 'Pembangunan Trotoar Jl. Sutan Syahrir Kec. Contoh Kota',
                        'nilai' => 'BUKAN_ANGKA',
                        'pelaksana' => 'CV. RAHASIA',
                        'panjang' => '115',
                        'lebar' => '4.9',
                    ],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('baru', 1);

        // Bila teks kegiatan tidak mencantumkan kecamatan sama sekali dan kolom kecamatan kosong, tetap ditolak dengan pesan jelas.
        $bad = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/trotoar?dry_run=1', [
                'columns' => ['tahun', 'no', 'kegiatan'],
                'rows' => [
                    [
                        '_row' => 7,
                        'tahun' => '2026',
                        'no' => '2',
                        'kegiatan' => 'Pembangunan Trotoar Jl. Sutan Syahrir',
                    ],
                ],
            ]);

        $bad->assertOk()->assertJsonPath('valid', false);
        $this->assertTrue(collect($bad->json('errors'))->contains(fn (array $e) => $e['field'] === 'kecamatan'));
    }

    public function test_dry_run_uses_target_year_when_file_has_no_tahun_column(): void
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        // Format lembar "2025" Rekap Kegiatan: tidak ada kolom Tahun, sehingga memakai Tahun Tujuan di halaman Ekspor/Impor.
        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/trotoar?dry_run=1', [
                '_columns' => ['no', 'kegiatan', 'panjang', 'lebar'],
                'tahun' => 2025,
                'rows' => [
                    ['_row' => 6, 'no' => '1', 'kegiatan' => 'Pembangunan Trotoar Jl. Letjend MT. Haryono - Anggrek Kec. Contoh Selatan (Lanjutan)', 'panjang' => '470', 'lebar' => '3,50 - 6,00'],
                    ['_row' => 7, 'no' => '2', 'kegiatan' => 'Pembangunan Trotoar Jl. Teuku Umar Kec. Contoh Kota (Lanjutan)', 'panjang' => '343', 'lebar' => '3,50 - 6,00'],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('baru', 2)
            ->assertJsonPath('tahun', [2025]);
    }

    public function test_dry_run_rejects_unregistered_and_locked_years(): void
    {
        Database::pdo()->exec('UPDATE tahun_inventaris SET terkunci = 1 WHERE tahun = 2025');
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/trotoar?dry_run=1', [
                '_columns' => ['tahun', 'no', 'kegiatan'],
                'tahun' => 2026,
                'rows' => [
                    ['_row' => 2, 'tahun' => '2030', 'no' => '1', 'kegiatan' => 'Pembangunan Trotoar Jl. Gajah Mada Kec. Contoh Selatan'],
                    ['_row' => 3, 'tahun' => '2025', 'no' => '2', 'kegiatan' => 'Pembangunan Trotoar Jl. Teuku Umar Kec. Contoh Kota'],
                    ['_row' => 4, 'tahun' => '', 'no' => '3', 'kegiatan' => 'Pembangunan Trotoar Jl. Sutan Syahrir Kec. Contoh Kota'],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', false)
            ->assertJsonPath('baru', 1)
            ->assertJsonPath('tahun', [2026]);
        $errors = collect($res->json('errors'));
        $this->assertTrue($errors->contains(fn (array $e) => $e['row'] === 2 && $e['field'] === 'tahun' && str_contains($e['message'], 'belum terdaftar')));
        $this->assertTrue($errors->contains(fn (array $e) => $e['row'] === 3 && $e['field'] === 'tahun' && str_contains($e['message'], 'dikunci')));
    }

    public function test_dry_run_compares_with_existing_rows_without_touching_contract_fields(): void
    {
        Database::pdo()->exec("INSERT INTO trotoar (tahun, no, jalan, kecamatan, kegiatan, nilai, pelaksana, panjang_m, lebar, kondisi) VALUES (2026, 4, 'Jl. Sutan Syahrir', 'Contoh Kota', 'Pembangunan Trotoar Jl. Sutan Syahrir Kec. Contoh Kota', 1964762100, 'CV. CONTOH TIGA', 115, '4.9', 0)");
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/trotoar?dry_run=1', [
                '_columns' => ['no', 'kegiatan', 'panjang', 'lebar'],
                'tahun' => 2026,
                'rows' => [
                    ['_row' => 9, 'no' => '4', 'kegiatan' => 'Pembangunan Trotoar Jl. Sutan Syahrir Kec. Contoh Kota', 'nilai' => '1', 'pelaksana' => 'CV. LAIN', 'panjang' => '115', 'lebar' => '4.9'],
                    ['_row' => 10, 'no' => '5', 'kegiatan' => 'Pembangunan Trotoar Jl. Melati Raya II (APBD-P) Lanjutan Kec. Contoh Tenggara', 'panjang' => '', 'lebar' => ''],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('baru', 1)
            ->assertJsonPath('tidak_berubah', 1)
            ->assertJsonPath('diperbarui', 0);
    }
}
