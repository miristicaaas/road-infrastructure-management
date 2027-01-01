<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use App\Database;
use App\Validation\ImportNormalizer;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

final class FormulirDdImportTest extends TestCase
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
        $pdo->exec('CREATE TABLE riwayat (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, tahun INTEGER NOT NULL, jenis TEXT NOT NULL, panjang_km REAL NOT NULL DEFAULT 0, lokasi TEXT NOT NULL DEFAULT "", uraian TEXT NOT NULL DEFAULT "", sumber_dana TEXT NOT NULL DEFAULT "", nilai INTEGER NOT NULL DEFAULT 0, kontraktor TEXT NOT NULL DEFAULT "", kondisi_sebelum INTEGER NULL, kondisi_sesudah INTEGER NULL, efek_kondisi TEXT NULL, foto_sebelum TEXT NULL, foto_sesudah TEXT NULL)');

        $pdo->exec("INSERT INTO tahun_inventaris (tahun, keterangan, terkunci) VALUES (2022, 'Data 2022', 0), (2024, 'Data 2024', 0), (2025, 'Data 2025', 0)");
        $pdo->exec("INSERT INTO ruas VALUES (11, 'Jalan Diponegoro', 'Contoh Kota', 'K', 1.2, 10, '[1.2,0,0,0,0]', '[1.2,0,0,0]', '', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO ruas_tahunan VALUES (2025, 11, 1.2, 10, '[1.2,0,0,0,0]', '[0.6400000000000001,0.56,0,0]', '1500', 'Catatan lama')");
        $pdo->exec("INSERT INTO jembatan VALUES ('99.99.011.001', 'Jembatan Contoh 1', 11, 'Contoh Kota', 6.5, 10.3, 1, '[\"G\",\"A\",\"T\",\"TA\"]', '[0,2,3,4]', 'GTI', '103', '', -6.02756, 106.84232)");
        $pdo->exec('INSERT INTO jembatan_tahunan SELECT 2025, * FROM jembatan');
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

    private function impor(string $jenis, array $columns, array $row): TestResponse
    {
        $session = $this->adminSession();
        $csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');

        return $this->withSession($session)
            ->withHeader('X-CSRF-TOKEN', $csrf)
            ->postJson("/api/impor/{$jenis}?dry_run=1", [
                'tahun' => 2025,
                '_columns' => $columns,
                'rows' => [['_row' => 9, ...$row]],
            ]);
    }

    public function test_reimporting_dd1_row_reports_no_change_despite_float_noise(): void
    {
        $this->impor('ruas', ['id', 'nama', 'kecamatan', 'panjang', 'lebar', 'hotmix', 'lapen', 'beton', 'telford', 'tanah', 'baik', 'sedang', 'rusak_ringan', 'rusak_berat'], [
            'id' => '11', 'nama' => 'Jalan Diponegoro', 'kecamatan' => 'Contoh Kota', 'panjang' => '1.2', 'lebar' => '10',
            'perkerasan' => ['1.2', '0', '0', '0', '0'], 'kondisi' => ['0.64', '0.56', '0', '0'],
        ])->assertOk()->assertJsonPath('valid', true)->assertJsonPath('tidak_berubah', 1)->assertJsonPath('diperbarui', 0);
    }

    public function test_ruas_columns_absent_from_file_keep_stored_values(): void
    {
        // Lebar, perkerasan, kecamatan, LHR, dan keterangan tidak ada di berkas: bila tidak dipertahankan, baris terhitung berubah.
        $columns = ['id', 'nama', 'panjang', 'baik', 'sedang', 'rusak_ringan', 'rusak_berat'];
        $row = ['id' => '11', 'nama' => 'Jalan Diponegoro', 'panjang' => '1.2', 'kondisi' => ['0.64', '0.56', '0', '0']];
        $this->impor('ruas', $columns, $row)->assertOk()->assertJsonPath('valid', true)->assertJsonPath('tidak_berubah', 1);

        $row['kondisi'] = ['0.2', '1', '0', '0'];
        $this->impor('ruas', $columns, $row)->assertOk()->assertJsonPath('valid', true)->assertJsonPath('diperbarui', 1);
    }

    public function test_reimporting_dd2_text_keeps_equivalent_stored_codes(): void
    {
        $columns = ['no', 'nama', 'kecamatan', 'panjang', 'lebar', 'bentang', 'tipe_atas', 'tipe_bawah', 'tipe_fondasi', 'tipe_lantai', 'kondisi_atas', 'kondisi_bawah', 'kondisi_fondasi', 'kondisi_lantai'];
        $row = [
            'no' => '99.99.011.001', 'nama' => 'Jembatan Contoh 1', 'kecamatan' => 'Contoh Kota', 'panjang' => '6.5', 'lebar' => '10.3', 'bentang' => '1',
            'tipe' => ['Gelagar', 'A', 'Tiang Pancang', 'Beton Bertulang'], 'kondisi' => ['Baik', 'Sedang', 'Rusak Ringan', 'Rusak Berat'],
        ];
        $this->impor('jembatan', $columns, $row)->assertOk()->assertJsonPath('valid', true)->assertJsonPath('tidak_berubah', 1);

        $row['tipe'][0] = 'Plat';
        $this->impor('jembatan', $columns, $row)->assertOk()->assertJsonPath('diperbarui', 1);
    }

    public function test_jembatan_components_absent_from_file_keep_stored_values(): void
    {
        $columns = ['no', 'nama', 'panjang', 'lebar', 'bentang', 'kondisi_atas'];
        $row = ['no' => '99.99.011.001', 'nama' => 'Jembatan Contoh 1', 'panjang' => '6.5', 'lebar' => '10.3', 'bentang' => '1', 'kondisi' => ['Baik']];
        $res = $this->impor('jembatan', $columns, $row)->assertOk();
        $this->assertSame([], $res->json('errors'));
        $this->assertSame(1, $res->json('tidak_berubah'));

        $row['kondisi'] = ['Rusak Ringan'];
        $this->impor('jembatan', $columns, $row)->assertOk()->assertJsonPath('valid', true)->assertJsonPath('diperbarui', 1);
    }

    public function test_light_kecamatan_typos_are_corrected_but_other_names_are_rejected(): void
    {
        $this->assertSame('Contoh Kota', ImportNormalizer::normalizeKecamatan('Conth Kota', $warning));
        $this->assertStringContainsString('Contoh Kota', (string) $warning);
        $this->assertSame('Contoh Tenggara', ImportNormalizer::normalizeKecamatan('Contoh Tengara', $warning));
        $this->assertSame('Jakarta', ImportNormalizer::normalizeKecamatan('Jakarta', $warning));
        $this->assertSame('Contoh', ImportNormalizer::normalizeKecamatan('Contoh', $warning));
    }

    public function test_akses_words_and_kode_jembatan_variants_are_normalized(): void
    {
        foreach (['Nasional' => 'N', '-' => 'N', 'Provinsi' => 'P', 'Kota' => 'K'] as $raw => $expected) {
            $result = ImportNormalizer::validateRuas([
                'nama' => 'Jalan A', 'kecamatan' => 'Contoh Kota', 'akses' => $raw, 'panjang' => '1', 'lebar' => '5',
                'perkerasan' => [1, 0, 0, 0, 0], 'kondisi' => [1, 0, 0, 0],
            ]);
            $this->assertSame($expected, $result['data']['akses']);
        }
        $this->assertSame('99.99.011.001', ImportNormalizer::normalizeKodeJembatan('99.99.011.001', $warning));
        $this->assertNull($warning);
        $this->assertSame('99.99.011.001', ImportNormalizer::normalizeKodeJembatan('99.99.11.1', $warning));
        $this->assertNotNull($warning);
    }
}
