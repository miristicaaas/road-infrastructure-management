<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use App\Database;
use Tests\TestCase;

final class JembatanMultiFormatImportTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $pdo = Database::pdo();
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('CREATE TABLE tahun_inventaris (tahun INTEGER PRIMARY KEY, keterangan TEXT NOT NULL DEFAULT "", terkunci INTEGER NOT NULL DEFAULT 0, dikunci_pada TEXT NULL, dikunci_oleh INTEGER NULL, created_by INTEGER NULL, created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NULL, username TEXT NOT NULL DEFAULT "", role TEXT NULL, aksi TEXT NOT NULL, entitas TEXT NOT NULL, kunci TEXT NOT NULL, hasil TEXT NOT NULL DEFAULT "berhasil", sebelum TEXT NULL, sesudah TEXT NULL, ip TEXT NOT NULL DEFAULT "", created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE ruas (id INTEGER PRIMARY KEY, nama TEXT NOT NULL, kecamatan TEXT NOT NULL, akses TEXT NOT NULL DEFAULT "K", panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE ruas_tahunan (tahun INTEGER NOT NULL, ruas_id INTEGER NOT NULL, panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, PRIMARY KEY (tahun, ruas_id), FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE CASCADE)');
        $pdo->exec('CREATE TABLE jembatan (no TEXT PRIMARY KEY, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE jembatan_tahunan (tahun INTEGER NOT NULL, no TEXT NOT NULL, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE trotoar (tahun INTEGER NOT NULL, no INTEGER NOT NULL, jalan TEXT NOT NULL, kecamatan TEXT NOT NULL, kegiatan TEXT NOT NULL, nilai INTEGER NULL, pelaksana TEXT NOT NULL DEFAULT "", panjang_m REAL NULL, lebar TEXT NOT NULL DEFAULT "", kondisi INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE riwayat (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, tahun INTEGER NOT NULL, jenis TEXT NOT NULL, panjang_km REAL NOT NULL DEFAULT 0, lokasi TEXT NOT NULL DEFAULT "", uraian TEXT NOT NULL DEFAULT "", sumber_dana TEXT NOT NULL DEFAULT "", nilai INTEGER NOT NULL DEFAULT 0, kontraktor TEXT NOT NULL DEFAULT "", kondisi_sebelum INTEGER NULL, kondisi_sesudah INTEGER NULL, efek_kondisi TEXT NULL, mode_foto TEXT NOT NULL DEFAULT "sebelum_sesudah")');
        $pdo->exec('CREATE TABLE riwayat_foto (id INTEGER PRIMARY KEY AUTOINCREMENT, riwayat_id INTEGER NOT NULL, kategori TEXT NOT NULL DEFAULT "lampiran", file_path TEXT NOT NULL UNIQUE, keterangan TEXT NOT NULL DEFAULT "", created_at TEXT NULL, FOREIGN KEY (riwayat_id) REFERENCES riwayat(id) ON DELETE CASCADE)');

        $pdo->exec("INSERT INTO tahun_inventaris (tahun, keterangan, terkunci) VALUES (2022, 'Data 2022', 0), (2024, 'Data 2024', 0), (2025, 'Data 2025', 0)");
        $pdo->exec("INSERT INTO ruas VALUES (11, 'Jalan Diponegoro', 'Contoh Kota', 'K', 1.2, 10, '[1.2,0,0,0,0]', '[1.2,0,0,0]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO ruas VALUES (355, 'Jalan Kenanga Baru', 'Contoh Utara', 'K', 1.0, 7, '[1.0,0,0,0,0]', '[1.0,0,0,0]', '', '', '', NULL, NULL)");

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

    public function test_dry_run_accepts_2022_ringkas_with_blank_kecamatan_and_text_kondisi(): void
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/jembatan?dry_run=1', [
                'tahun' => 2022,
                'columns' => ['no', 'nama', 'kecamatan', 'panjang', 'lebar', 'bentang', 'tipe_atas', 'tipe_bawah', 'tipe_fondasi', 'tipe_lantai', 'kondisi_atas', 'kondisi_bawah', 'kondisi_fondasi', 'kondisi_lantai'],
                'rows' => [
                    [
                        '_row' => 9,
                        'no' => '99.99.011.001',
                        'nama' => 'Jembatan Contoh 1',
                        'kecamatan' => '',
                        'panjang' => '6.5',
                        'lebar' => '10.3',
                        'bentang' => '1',
                        'tipe' => ['Gelagar', 'Cap', 'Tiang Pancang', 'Beton Bertulang'],
                        'kondisi' => ['Baik', 'Baik', 'Sedang', 'Baik'],
                    ],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('baru', 1)
            ->assertJsonPath('errors', []);

        $warnings = $res->json('warnings');
        $this->assertTrue(
            collect($warnings)->contains(fn (array $w) => $w['field'] === 'kecamatan' && str_contains($w['message'], 'Contoh Kota')),
            'Kecamatan kosong pada format 2022 seharusnya diisi otomatis dari data ruas.',
        );
    }

    public function test_dry_run_accepts_2025_ringkas_and_dd2_with_rusakberat_typo_and_jpo(): void
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/jembatan?dry_run=1', [
                'tahun' => 2025,
                'columns' => ['no', 'nama', 'ruas_id', 'kecamatan', 'panjang', 'lebar', 'bentang', 'tipe_atas', 'tipe_bawah', 'tipe_fondasi', 'tipe_lantai', 'kondisi_atas', 'kondisi_bawah', 'kondisi_fondasi', 'kondisi_lantai', 'tipe_struktur', 'sta', 'lat', 'lng'],
                'rows' => [
                    [
                        '_row' => 10,
                        'no' => '99.99.355.001',
                        'nama' => 'Jembatan Rusak Berat',
                        'ruas_id' => '355',
                        'kecamatan' => 'Contoh Utara',
                        'panjang' => '12',
                        'lebar' => '7',
                        'bentang' => '3',
                        'tipe' => ['Gelagar', 'Cap', 'Tiang Pancang', 'Beton Bertulang'],
                        'kondisi' => ['Sedang', 'Rusak Ringan', 'RusakBerat', 'Rusak Berat'],
                        'tipe_struktur' => 'Kayu Beton',
                        'sta' => '0+130',
                        'lat' => '-6.00463',
                        'lng' => '106.86482',
                    ],
                    [
                        '_row' => 184,
                        'no' => '99.99.JPO.001',
                        'nama' => 'JPO Contoh Satu',
                        'ruas_id' => 'JPO',
                        'kecamatan' => 'Contoh Tenggara',
                        'panjang' => '9.3',
                        'lebar' => '3.03',
                        'bentang' => '1',
                        'tipe' => ['Gelagar', 'Dinding Penuh', 'Tiang Pancang', 'Beton Bertulang'],
                        'kondisi' => ['Baik', 'Baik', 'Baik', 'Baik'],
                        'tipe_struktur' => 'GBI',
                        'sta' => '0+000 238',
                        'lat' => '-6.051597',
                        'lng' => '106.846585',
                    ],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('baru', 2)
            ->assertJsonPath('errors', []);
    }

    public function test_dry_run_rejects_unknown_kondisi_and_jpo_without_kecamatan(): void
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        $res = $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson('/api/impor/jembatan?dry_run=1', [
                'tahun' => 2025,
                'columns' => ['no', 'nama', 'kecamatan', 'panjang', 'lebar', 'bentang', 'tipe_atas', 'tipe_bawah', 'tipe_fondasi', 'tipe_lantai', 'kondisi_atas', 'kondisi_bawah', 'kondisi_fondasi', 'kondisi_lantai'],
                'rows' => [
                    [
                        '_row' => 15,
                        'no' => '99.99.JPO.009',
                        'nama' => 'JPO Tanpa Kecamatan',
                        'kecamatan' => '',
                        'panjang' => '8',
                        'lebar' => '3',
                        'bentang' => '1',
                        'tipe' => ['Gelagar', 'Dinding Penuh', 'Tiang Pancang', 'Beton Bertulang'],
                        'kondisi' => ['Baik', 'Bocor', 'Baik', 'Baik'],
                    ],
                ],
            ]);

        $res->assertOk()
            ->assertJsonPath('valid', false);

        $errors = collect($res->json('errors'));
        $this->assertTrue($errors->contains(fn (array $e) => $e['field'] === 'kondisi_bawah'));
        $this->assertTrue($errors->contains(fn (array $e) => $e['field'] === 'kecamatan'));
    }

    public function test_yearly_jembatan_endpoint_falls_back_to_master_coordinates(): void
    {
        $pdo = Database::pdo();
        $pdo->exec("INSERT INTO jembatan VALUES ('99.99.011.001', 'Jembatan Contoh 1', 11, 'Contoh Kota', 6.5, 10.3, 1, '[\"Gelagar\",\"Cap\",\"Tiang Pancang\",\"Beton Bertulang\"]', '[0,0,0,0]', 'GTI', '0+103', '', -6.02756, 106.84232)");
        $pdo->exec("INSERT INTO jembatan_tahunan VALUES (2025, '99.99.011.001', 'Jembatan Contoh 1', 11, 'Contoh Kota', 6.5, 10.3, 1, '[\"Gelagar\",\"Cap\",\"Tiang Pancang\",\"Beton Bertulang\"]', '[0,0,0,0]', '', '', '', NULL, NULL)");

        $res = $this->withSession($this->adminSession())->getJson('/api/jembatan?tahun=2025');
        $res->assertOk()
            ->assertJsonPath('data.0.no', '99.99.011.001')
            ->assertJsonPath('data.0.lat', -6.02756)
            ->assertJsonPath('data.0.lng', 106.84232)
            ->assertJsonPath('data.0.tipe_struktur', 'GTI')
            ->assertJsonPath('data.0.sta', '0+103');
    }
}
