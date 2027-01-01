<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use App\Database;
use App\Domain\KategoriDokumen;
use Illuminate\Http\UploadedFile;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

final class PemeliharaanFotoAndReportTest extends TestCase
{
    /** 1x1 pixel valid PNG (tidak memerlukan ext-gd untuk pengujian). */
    private const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    private const KEGIATAN = [
        'objek' => 'ruas', 'ref' => '10', 'tahun' => 2026, 'jenis' => 'Overlay Hotmix', 'panjang' => 0.5,
        'lokasi' => 'STA 0+000 - 0+500', 'uraian' => 'Pelapisan ulang aspal hotmix', 'nilai' => 750000000,
        'kontraktor' => 'CV Karya Maju', 'auto_sync' => false,
    ];

    private string $uploadDir = '';

    /** @var list<string> */
    private array $tempFiles = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->uploadDir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'sijalan_foto_test_'.bin2hex(random_bytes(5));
        mkdir($this->uploadDir, 0750, true);
        config(['sijalan.upload_dir' => $this->uploadDir]);

        $pdo = Database::pdo();
        $pdo->exec('PRAGMA foreign_keys = ON');
        // Fungsi MySQL yang dipakai kueri dokumen tetapi belum tentu ada di SQLite.
        $pdo->sqliteCreateFunction('IF', static fn ($syarat, $ya, $tidak) => $syarat ? $ya : $tidak, 3);
        $pdo->sqliteCreateFunction('CONCAT', static fn (...$teks): string => implode('', $teks));
        $pdo->exec('CREATE TABLE tahun_inventaris (tahun INTEGER PRIMARY KEY, keterangan TEXT NOT NULL DEFAULT "", terkunci INTEGER NOT NULL DEFAULT 0, dikunci_pada TEXT NULL, dikunci_oleh INTEGER NULL, created_by INTEGER NULL, created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, full_name TEXT NOT NULL DEFAULT "")');
        $pdo->exec('CREATE TABLE pengaturan_instansi (id INTEGER PRIMARY KEY, nama_instansi TEXT NOT NULL, unit_kerja TEXT NOT NULL, kota TEXT NOT NULL, tagline TEXT NOT NULL, alamat TEXT NOT NULL DEFAULT "", kontak TEXT NOT NULL DEFAULT "", footer_laporan TEXT NOT NULL DEFAULT "", logo_path TEXT NULL, updated_at TEXT NULL, updated_by INTEGER NULL)');
        $pdo->exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NULL, username TEXT NOT NULL DEFAULT "", role TEXT NULL, aksi TEXT NOT NULL, entitas TEXT NOT NULL, kunci TEXT NOT NULL, hasil TEXT NOT NULL DEFAULT "berhasil", sebelum TEXT NULL, sesudah TEXT NULL, ip TEXT NOT NULL DEFAULT "", created_at TEXT NULL)');
        $pdo->exec('CREATE TABLE ruas (id INTEGER PRIMARY KEY, nama TEXT NOT NULL, kecamatan TEXT NOT NULL, akses TEXT NOT NULL DEFAULT "K", panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE ruas_tahunan (tahun INTEGER NOT NULL, ruas_id INTEGER NOT NULL, panjang_km REAL NOT NULL, lebar_m REAL NOT NULL, perkerasan_km TEXT NOT NULL, kondisi_km TEXT NOT NULL, lhr TEXT NOT NULL DEFAULT "", keterangan TEXT NULL, PRIMARY KEY (tahun, ruas_id), FOREIGN KEY (ruas_id) REFERENCES ruas(id) ON DELETE CASCADE)');
        $pdo->exec('CREATE TABLE jembatan (no TEXT PRIMARY KEY, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL)');
        $pdo->exec('CREATE TABLE jembatan_tahunan (tahun INTEGER NOT NULL, no TEXT NOT NULL, nama TEXT NOT NULL, ruas_id INTEGER NULL, kecamatan TEXT NOT NULL, panjang_m REAL NOT NULL, lebar_m REAL NOT NULL, bentang INTEGER NOT NULL, tipe TEXT NOT NULL, kondisi TEXT NOT NULL, tipe_struktur TEXT NOT NULL DEFAULT "", sta TEXT NOT NULL DEFAULT "", maps_url TEXT NOT NULL DEFAULT "", lat REAL NULL, lng REAL NULL, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE trotoar (tahun INTEGER NOT NULL, no INTEGER NOT NULL, jalan TEXT NOT NULL, kecamatan TEXT NOT NULL, kegiatan TEXT NOT NULL, nilai INTEGER NULL, pelaksana TEXT NOT NULL DEFAULT "", panjang_m REAL NULL, lebar TEXT NOT NULL DEFAULT "", kondisi INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tahun, no))');
        $pdo->exec('CREATE TABLE riwayat (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, tahun INTEGER NOT NULL, jenis TEXT NOT NULL, panjang_km REAL NOT NULL DEFAULT 0, lokasi TEXT NOT NULL DEFAULT "", uraian TEXT NOT NULL DEFAULT "", sumber_dana TEXT NOT NULL DEFAULT "", nilai INTEGER NOT NULL DEFAULT 0, kontraktor TEXT NOT NULL DEFAULT "", kondisi_sebelum INTEGER NULL, kondisi_sesudah INTEGER NULL, efek_kondisi TEXT NULL, mode_foto TEXT NOT NULL DEFAULT "sebelum_sesudah")');
        $pdo->exec('CREATE TABLE riwayat_foto (id INTEGER PRIMARY KEY AUTOINCREMENT, riwayat_id INTEGER NOT NULL, kategori TEXT NOT NULL DEFAULT "lampiran", file_path TEXT NOT NULL UNIQUE, keterangan TEXT NOT NULL DEFAULT "", created_at TEXT NULL, FOREIGN KEY (riwayat_id) REFERENCES riwayat(id) ON DELETE CASCADE)');
        $pdo->exec('CREATE TABLE dokumen (id INTEGER PRIMARY KEY AUTOINCREMENT, objek TEXT NOT NULL, ruas_id INTEGER NULL, jembatan_no TEXT NULL, trotoar_tahun INTEGER NULL, trotoar_no INTEGER NULL, riwayat_id INTEGER NULL, kategori TEXT NOT NULL, judul TEXT NOT NULL, nomor TEXT NOT NULL DEFAULT "", tanggal TEXT NULL, url TEXT NOT NULL DEFAULT "", file_path TEXT NULL, file_nama TEXT NULL, file_tipe TEXT NULL, file_ukuran INTEGER NULL, keterangan TEXT NOT NULL DEFAULT "")');

        $pdo->exec("INSERT INTO tahun_inventaris (tahun, keterangan, terkunci) VALUES (2026, 'Aktif', 0)");
        $pdo->exec("INSERT INTO pengaturan_instansi (id, nama_instansi, unit_kerja, kota, tagline, alamat, kontak, footer_laporan) VALUES (1, 'Dinas PUPR Kota Contoh', 'BINA MARGA', 'Kota Contoh', 'SI Jalan', 'Jl. A. Yani No. 1', '(0561) 123456', 'Dinas PUPR Kota Contoh — Bidang Bina Marga')");
        $pdo->exec("INSERT INTO ruas VALUES (10, 'Jl. Gajah Mada', 'Contoh Selatan', 'N', 2.5, 12, '[2.5,0,0,0,0]', '[1.5,0.5,0.5,0]', '5000', '', '', NULL, NULL)");
        $pdo->exec("INSERT INTO ruas_tahunan VALUES (2026, 10, 2.5, 12, '[2.5,0,0,0,0]', '[1.5,0.5,0.5,0]', '5000', '')");

        Auth::setUserLoader(static fn (int $id): ?array => $id === 1
            ? ['id' => 1, 'username' => 'admin', 'full_name' => 'Admin Bina Marga', 'role' => 'Admin', 'is_active' => 1, 'password_version' => 1, 'must_change_password' => 0]
            : null);
    }

    protected function tearDown(): void
    {
        Auth::setUserLoader(null);
        foreach ($this->tempFiles as $tmp) {
            @unlink($tmp);
        }
        if ($this->uploadDir !== '' && is_dir($this->uploadDir)) {
            foreach (glob($this->uploadDir.DIRECTORY_SEPARATOR.'*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir($this->uploadDir);
        }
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

    private function makePngUpload(string $filename): UploadedFile
    {
        $tmp = tempnam(sys_get_temp_dir(), 'png_');
        file_put_contents($tmp, base64_decode(self::TINY_PNG_BASE64, true));
        $this->tempFiles[] = $tmp;

        return new UploadedFile($tmp, $filename, 'image/png', null, true);
    }

    private function makeFakeTextAsPng(string $filename): UploadedFile
    {
        $tmp = tempnam(sys_get_temp_dir(), 'txt_');
        file_put_contents($tmp, 'ini bukan berkas gambar png yang sah');
        $this->tempFiles[] = $tmp;

        return new UploadedFile($tmp, $filename, 'image/png', null, true);
    }

    private string $csrf = '';

    private function api(string $method, string $uri, array $data = []): TestResponse
    {
        $session = $this->adminSession();
        if ($this->csrf === '') {
            $this->csrf = (string) $this->withSession($session)->getJson('/api/auth/csrf')->json('token');
        }

        return $this->withSession($session)->withHeader('X-CSRF-TOKEN', $this->csrf)->json($method, $uri, $data);
    }

    private function buatKegiatan(array $data = []): int
    {
        return (int) $this->api('POST', '/api/riwayat', $data + self::KEGIATAN)->assertOk()->json('data.id');
    }

    /** Kegiatan trotoar yang memperbaiki kondisi 2 (Rusak Ringan) menjadi 0 (Baik). */
    private const PERBAIKAN_TROTOAR = [
        'objek' => 'trotoar', 'ref' => '2026:7', 'tahun' => 2026, 'jenis' => 'Rehabilitasi', 'panjang' => 0,
        'kondisi_sebelum' => 2, 'kondisi_sesudah' => 0, 'auto_sync' => true,
    ];

    private function siapkanTrotoar(): void
    {
        // Penyimpanan ruas dan jembatan memakai sintaks khusus MySQL, jadi alur kegiatan diuji lewat trotoar.
        Database::pdo()->exec("INSERT INTO trotoar (tahun, no, jalan, kecamatan, kegiatan, kondisi) VALUES (2026, 7, 'Jl. Uji', 'Contoh Kota', 'Awal', 2)");
    }

    private function kondisiTrotoar(): int
    {
        return (int) $this->api('GET', '/api/trotoar/2026/7')->assertOk()->json('data.kondisi');
    }

    public function test_menghapus_kegiatan_hanya_mengembalikan_perubahan_yang_dibuatnya(): void
    {
        $this->siapkanTrotoar();

        // [data yang berbeda, kondisi setelah disimpan]
        $kasus = [
            'biasa' => [[], 0],
            'sinkronisasi dimatikan' => [['auto_sync' => false], 2],
            'kondisi sebelum kosong' => [['kondisi_sebelum' => null], 0],
            'kondisi sebelum salah isi' => [['kondisi_sebelum' => 3], 0],
        ];
        foreach ($kasus as $nama => [$data, $harapan]) {
            $id = $this->buatKegiatan($data + self::PERBAIKAN_TROTOAR);
            $this->assertSame($harapan, $this->kondisiTrotoar(), "simpan: {$nama}");
            $this->api('DELETE', "/api/riwayat/{$id}")->assertOk();
            $this->assertSame(2, $this->kondisiTrotoar(), "hapus: {$nama}");
        }

        // Kondisi sudah baik sejak awal: kegiatan tidak mengubah apa pun, jadi tidak ada yang dikembalikan.
        Database::pdo()->exec('UPDATE trotoar SET kondisi = 0');
        $id = $this->buatKegiatan(self::PERBAIKAN_TROTOAR);
        $this->api('DELETE', "/api/riwayat/{$id}")->assertOk();
        $this->assertSame(0, $this->kondisiTrotoar());
    }

    public function test_mengubah_kegiatan_mengganti_efek_lama(): void
    {
        $this->siapkanTrotoar();
        $id = $this->buatKegiatan(self::PERBAIKAN_TROTOAR);

        $this->api('PUT', "/api/riwayat/{$id}", ['kondisi_sesudah' => 1] + self::PERBAIKAN_TROTOAR)->assertOk();
        $this->assertSame(1, $this->kondisiTrotoar());

        $this->api('DELETE', "/api/riwayat/{$id}")->assertOk();
        $this->assertSame(2, $this->kondisiTrotoar());
    }

    public function test_kegiatan_lama_tanpa_catatan_perubahan_tidak_menyentuh_kondisi(): void
    {
        $this->siapkanTrotoar();
        $id = $this->buatKegiatan(self::PERBAIKAN_TROTOAR);
        Database::pdo()->exec("UPDATE riwayat SET efek_kondisi = NULL WHERE id = {$id}");

        $ubah = $this->api('PUT', "/api/riwayat/{$id}", ['kondisi_sesudah' => 1] + self::PERBAIKAN_TROTOAR)->assertOk();
        $this->assertStringContainsString('Periksa kondisi', (string) $ubah->json('sync.summary'));
        $hapus = $this->api('DELETE', "/api/riwayat/{$id}")->assertOk();
        $this->assertStringContainsString('Periksa kondisi', (string) $hapus->json('sync.summary'));
        $this->assertSame(0, $this->kondisiTrotoar());
    }

    public function test_tahun_trotoar_harus_terdaftar(): void
    {
        $trotoar = ['no' => 1, 'jalan' => 'Jl. Uji', 'kecamatan' => 'Contoh Kota', 'kegiatan' => 'Uji', 'kondisi' => 0];

        foreach ([20266, 2030] as $tahun) {
            $this->api('POST', '/api/trotoar', ['tahun' => $tahun] + $trotoar)->assertStatus(422)->assertJsonStructure(['details' => ['tahun']]);
        }
        $this->api('POST', '/api/trotoar', ['tahun' => 2026] + $trotoar)->assertOk();

        // Data salah ketik yang terlanjur tersimpan tidak boleh menjadi tahun bawaan aplikasi.
        Database::pdo()->exec("INSERT INTO trotoar (tahun, no, jalan, kecamatan, kegiatan) VALUES (20266, 1, 'Jl. Uji', 'Contoh Kota', 'Uji')");
        $this->api('GET', '/api/tahun')->assertOk()->assertJsonPath('years', [2026]);
    }

    private function unggah(int $id, string $kategori, string $keterangan = '', ?UploadedFile $file = null): TestResponse
    {
        $this->api('GET', '/api/auth/csrf');

        return $this->post("/api/riwayat/{$id}/foto", [
            'kategori' => $kategori,
            'keterangan' => $keterangan,
            'foto' => $file ?? $this->makePngUpload('foto.png'),
        ], ['Accept' => 'application/json']);
    }

    private function jumlahBerkas(): int
    {
        return count(glob($this->uploadDir.DIRECTORY_SEPARATOR.'*') ?: []);
    }

    public function test_photo_count_is_unlimited_and_images_are_served(): void
    {
        $id = $this->buatKegiatan();
        foreach (['sebelum' => 3, 'sesudah' => 4, 'lampiran' => 18] as $kategori => $jumlah) {
            for ($i = 1; $i <= $jumlah; $i++) {
                $this->unggah($id, $kategori, "{$kategori} {$i}")->assertOk()->assertJsonPath('data.kategori', $kategori);
            }
        }

        $foto = $this->api('GET', "/api/riwayat/{$id}")->assertOk()->json('data.foto');
        $this->assertCount(25, $foto);
        $this->assertSame('sebelum 1', $foto[0]['keterangan']);
        $this->assertArrayNotHasKey('file_path', $foto[0]);
        $this->assertSame(25, $this->jumlahBerkas());

        $img = $this->get($foto[0]['url'])->assertOk();
        $img->assertHeader('Content-Type', 'image/png');
        $img->assertHeader('Content-Security-Policy', "sandbox; default-src 'none'");

        // Foto hanya dapat dibuka lewat kegiatan pemiliknya.
        $lain = $this->buatKegiatan();
        $this->getJson("/api/riwayat/{$lain}/foto/{$foto[0]['id']}")->assertStatus(404);
    }

    public function test_rejects_invalid_photo_uploads(): void
    {
        $id = $this->buatKegiatan();
        $this->unggah($id, 'sebelum', '', $this->makeFakeTextAsPng('palsu.png'))
            ->assertStatus(422)->assertJsonStructure(['details' => ['foto']]);
        $this->unggah($id, 'lainnya')->assertStatus(422);
        $this->unggah($id, 'sebelum', str_repeat('a', 201))->assertStatus(422);
        $this->api('POST', "/api/riwayat/{$id}/foto", ['kategori' => 'sebelum'])->assertStatus(422);
        $this->unggah(9999, 'sebelum')->assertStatus(404);
        $this->api('POST', '/api/riwayat', ['mode_foto' => 'acak'] + self::KEGIATAN)->assertStatus(422);
        $this->assertSame(0, $this->jumlahBerkas());

        Database::pdo()->exec('UPDATE tahun_inventaris SET terkunci = 1');
        $this->unggah($id, 'sebelum')->assertStatus(423);
        $this->assertSame(0, $this->jumlahBerkas());
    }

    public function test_lampiran_mode_keeps_every_photo_as_attachment(): void
    {
        $id = $this->buatKegiatan(['mode_foto' => 'lampiran']);
        $this->unggah($id, 'sebelum')->assertOk()->assertJsonPath('data.kategori', 'lampiran');

        // Beralih dari sebelum–sesudah ke lampiran: foto tidak hilang, hanya berpindah kelompok.
        $id = $this->buatKegiatan();
        $this->unggah($id, 'sebelum');
        $this->unggah($id, 'sesudah');
        $data = $this->api('PUT', "/api/riwayat/{$id}", ['mode_foto' => 'lampiran'] + self::KEGIATAN)->assertOk()->json('data');
        $this->assertSame('lampiran', $data['mode_foto']);
        $this->assertSame(['lampiran', 'lampiran'], array_column($data['foto'], 'kategori'));

        // Pembaruan tanpa mode_foto tidak mengubah pilihan sebelumnya.
        $this->api('PUT', "/api/riwayat/{$id}", self::KEGIATAN)->assertOk()->assertJsonPath('data.mode_foto', 'lampiran');
    }

    public function test_update_edits_and_removes_photos_and_delete_cleans_disk(): void
    {
        $id = $this->buatKegiatan();
        $lain = $this->buatKegiatan();
        $a = $this->unggah($id, 'sebelum')->json('data.id');
        $b = $this->unggah($id, 'sesudah')->json('data.id');
        $c = $this->unggah($id, 'lampiran')->json('data.id');
        $asing = $this->unggah($lain, 'sebelum', 'milik lain')->json('data.id');

        $data = $this->api('PUT', "/api/riwayat/{$id}", [
            'foto' => [
                ['id' => $b, 'kategori' => 'lampiran', 'keterangan' => 'Pekerjaan selesai'],
                ['id' => $asing, 'kategori' => 'lampiran', 'keterangan' => 'diubah'],
            ],
            'hapus_foto' => [$a, $asing],
        ] + self::KEGIATAN)->assertOk()->json('data');

        $this->assertSame([$b, $c], array_column($data['foto'], 'id'));
        $this->assertSame('lampiran', $data['foto'][0]['kategori']);
        $this->assertSame('Pekerjaan selesai', $data['foto'][0]['keterangan']);
        $this->assertSame('milik lain', $this->api('GET', "/api/riwayat/{$lain}")->json('data.foto.0.keterangan'));
        $this->assertSame(3, $this->jumlahBerkas());

        $this->api('DELETE', "/api/riwayat/{$id}")->assertOk();
        $this->assertSame(1, $this->jumlahBerkas());
    }

    public function test_pdf_report_routes_require_auth_and_render_all_photos_with_zero_inline_scripts(): void
    {
        $id = $this->buatKegiatan(['kondisi_sebelum' => 2, 'kondisi_sesudah' => 0]);
        foreach (['sebelum', 'sebelum', 'sesudah', 'lampiran'] as $i => $kategori) {
            $this->unggah($id, $kategori, "Keterangan {$i}");
        }
        $lampiranSaja = $this->buatKegiatan(['mode_foto' => 'lampiran', 'jenis' => 'Pembersihan Drainase']);
        $this->unggah($lampiranSaja, 'lampiran');
        $urls = array_column($this->api('GET', "/api/riwayat/{$id}")->json('data.foto'), 'url');
        $this->assertCount(4, $urls);

        Database::pdo()->exec("INSERT INTO dokumen (objek, ruas_id, riwayat_id, kategori, judul, nomor, tanggal, file_nama) VALUES ('ruas', 10, {$id}, 'Berita Acara (PHO / FHO)', 'BAST Pemeliharaan 2026', 'BA-01/2026', '2026-09-10', 'bast.pdf')");

        // Tanpa sesi login -> dialihkan ke /#login
        $this->flushSession();
        $this->get('/laporan/pemeliharaan')->assertRedirect('/#login');
        $this->get("/laporan/pemeliharaan/{$id}")->assertRedirect('/#login');

        // Rekap (landscape + tanda tangan)
        $rekap = $this->withSession($this->adminSession())->get('/laporan/pemeliharaan?tahun=2026&orientasi=landscape&jabatan=Kepala+Bidang+Bina+Marga&nama_pejabat=Ir.+Budi+Santoso&nip=198001012005011001');
        $rekapHtml = $rekap->assertOk()->getContent();
        foreach (['Dinas PUPR Kota Contoh', 'Jl. Gajah Mada', 'Ir. Budi Santoso', 'NIP. 198001012005011001', '/report-landscape.css', '/js/report-print.js', '5 foto', ...$urls] as $teks) {
            $this->assertStringContainsString($teks, $rekapHtml);
        }

        // Detail (autoprint + dokumen terlampir)
        $detailHtml = $this->get("/laporan/pemeliharaan/{$id}?autoprint=1")->assertOk()->getContent();
        foreach (['data-autoprint="1"', 'BAST Pemeliharaan 2026', 'Dokumentasi Foto Sebelum &amp; Sesudah', 'Lampiran Foto Lainnya', 'Keterangan 3', ...$urls] as $teks) {
            $this->assertStringContainsString($teks, $detailHtml);
        }

        // Mode lampiran: tidak ada kotak sebelum/sesudah maupun baris kondisi kosong.
        $lampiranHtml = $this->get("/laporan/pemeliharaan/{$lampiranSaja}")->assertOk()->getContent();
        $this->assertStringContainsString('Lampiran Foto Kegiatan', $lampiranHtml);
        $this->assertStringNotContainsString('Sebelum', $lampiranHtml);
        $this->assertStringNotContainsString('photo-empty', $lampiranHtml);

        foreach ([$rekapHtml, $detailHtml, $lampiranHtml] as $html) {
            $this->assertDoesNotMatchRegularExpression('/<script(?![^>]*\bsrc=)[^>]*>/i', $html);
            $this->assertDoesNotMatchRegularExpression('/\son[a-z]+\s*=/i', $html);
        }
    }

    public function test_pdf_report_hides_photo_section_and_boxes_without_photos(): void
    {
        $id = $this->buatKegiatan(['kondisi_sebelum' => 2, 'kondisi_sesudah' => 0]);
        Database::pdo()->exec("INSERT INTO dokumen (objek, ruas_id, riwayat_id, kategori, judul) VALUES ('ruas', 10, {$id}, 'Kontrak', 'Kontrak 2026')");
        $buka = fn (string $url): string => $this->withSession($this->adminSession())->get($url)->assertOk()->getContent();

        // Tanpa foto: tidak ada bagian, kolom, maupun keterangan foto; nomor dokumen menyesuaikan.
        $detail = $buka("/laporan/pemeliharaan/{$id}");
        $this->assertStringNotContainsStringIgnoringCase('foto', $detail);
        $this->assertStringContainsString('3. Dokumen Lampiran Terkait', $detail);
        $rekap = str_replace('kpi-grid tanpa-foto', '', $buka('/laporan/pemeliharaan?tahun=2026'));
        $this->assertStringNotContainsStringIgnoringCase('foto', $rekap);

        // Hanya foto sebelum: kotak sesudah yang kosong tidak dicetak.
        $this->unggah($id, 'sebelum', 'Lubang di STA 0+100');
        $detail = $buka("/laporan/pemeliharaan/{$id}");
        $this->assertStringContainsString('3. Dokumentasi Foto Sebelum Kegiatan (1 foto)', $detail);
        $this->assertStringContainsString('4. Dokumen Lampiran Terkait', $detail);
        $this->assertSame(1, substr_count($detail, 'class="photo-card"'));

        // Rekap campuran: kegiatan tanpa foto tidak masuk lampiran foto.
        $this->buatKegiatan(['jenis' => 'Pembersihan Drainase']);
        $rekap = $buka('/laporan/pemeliharaan?tahun=2026');
        $this->assertStringContainsString('Lampiran Dokumentasi Foto (1 Kegiatan)', $rekap);
        $this->assertSame(1, substr_count($rekap, 'class="photo-record"'));
        $this->assertStringNotContainsString('Belum', $rekap);
    }

    public function test_ruas_accepts_many_standalone_photos_without_kegiatan(): void
    {
        foreach (['Drainase kiri', 'Drainase kanan', 'Simpang'] as $judul) {
            $this->api('POST', '/api/dokumen', [
                'objek' => 'ruas', 'ref' => '10', 'kategori' => 'Foto Dokumentasi', 'judul' => $judul,
                'tanggal' => '2026-02-01', 'berkas' => $this->makePngUpload('IMG_1.png'),
            ])->assertOk()->assertJsonPath('data.file_tipe', 'image/png')->assertJsonPath('data.riwayat_id', null);
        }

        $data = $this->api('GET', '/api/dokumen?objek=ruas&ref=10')->assertOk()->json('data');
        $this->assertCount(3, $data);
        $this->assertCount(3, glob($this->uploadDir.DIRECTORY_SEPARATOR.'*') ?: []);
    }

    public function test_dokumen_kategori_can_be_added_by_user(): void
    {
        $dokumen = ['objek' => 'ruas', 'ref' => '10', 'judul' => 'Dokumen A', 'url' => 'https://example.com/a.pdf'];

        $awal = $this->api('GET', '/api/dokumen/kategori')->assertOk()->json('data');
        $this->assertSame(KategoriDokumen::DAFTAR, $awal);

        $this->api('POST', '/api/dokumen', ['kategori' => "  Surat   Hibah\tTanah "] + $dokumen)
            ->assertOk()->assertJsonPath('data.kategori', 'Surat Hibah Tanah');
        // Kategori yang sama dengan huruf berbeda tidak menjadi kategori ganda.
        $this->api('POST', '/api/dokumen', ['kategori' => 'surat hibah tanah'] + $dokumen)
            ->assertOk()->assertJsonPath('data.kategori', 'Surat Hibah Tanah');
        $this->api('POST', '/api/dokumen', ['kategori' => 'KONTRAK'] + $dokumen)
            ->assertOk()->assertJsonPath('data.kategori', 'Kontrak');

        $akhir = $this->api('GET', '/api/dokumen/kategori')->assertOk()->json('data');
        $this->assertCount(count(KategoriDokumen::DAFTAR) + 1, $akhir);
        $this->assertSame(['Surat Hibah Tanah', 'Lainnya'], array_slice($akhir, -2));

        foreach (['', '   ', str_repeat('a', 61)] as $salah) {
            $this->api('POST', '/api/dokumen', ['kategori' => $salah] + $dokumen)
                ->assertStatus(422)->assertJsonStructure(['details' => ['kategori']]);
        }
    }
}
