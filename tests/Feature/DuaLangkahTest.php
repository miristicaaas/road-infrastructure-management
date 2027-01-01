<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth;
use App\Database;
use App\Repository\DuaLangkahRepository;
use App\Support\Totp;
use Tests\TestCase;

final class DuaLangkahTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $pdo = Database::pdo();
        $pdo->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password_hash TEXT, is_active INTEGER DEFAULT 1, totp_rahasia TEXT NULL, totp_aktif_pada TEXT NULL, totp_langkah INTEGER NULL, totp_pemulihan TEXT NULL)');
        $pdo->exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NULL, username TEXT, role TEXT NULL, aksi TEXT, entitas TEXT, kunci TEXT, hasil TEXT, sebelum TEXT NULL, sesudah TEXT NULL, ip TEXT)');
        $pdo->prepare('INSERT INTO users (id, username, password_hash) VALUES (1, ?, ?)')->execute(['admin', password_hash('Sandi-Uji-2027', PASSWORD_BCRYPT, ['cost' => 4])]);
        Auth::setUserLoader(static fn (int $id): ?array => $id === 1
            ? ['id' => 1, 'username' => 'admin', 'full_name' => 'Admin', 'role' => 'Admin', 'is_active' => 1, 'password_version' => 1, 'must_change_password' => 0]
            : null);
    }

    protected function tearDown(): void
    {
        Auth::setUserLoader(null);
        parent::tearDown();
    }

    private function kirim(string $jalur, array $isi): \Illuminate\Testing\TestResponse
    {
        $sesi = ['user' => ['id' => 1, 'username' => 'admin', 'role' => 'Admin'], 'password_version' => 1, 'last_activity' => time()];
        $csrf = (string) $this->withSession($sesi)->getJson('/api/auth/csrf')->json('token');

        return $this->withSession($sesi)->withHeader('X-CSRF-TOKEN', $csrf)->postJson("/api/auth/2fa/{$jalur}", $isi);
    }

    public function test_kode_sesuai_contoh_rfc_6238(): void
    {
        $rahasia = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
        foreach ([59 => '287082', 1111111109 => '081804', 1234567890 => '005924', 2000000000 => '279037'] as $waktu => $kode) {
            $this->assertSame($kode, Totp::kode($rahasia, intdiv($waktu, 30)));
        }
        $this->assertNull(Totp::cocokkan($rahasia, '287082', null, 59 + 300));
        $this->assertNull(Totp::cocokkan($rahasia, "287082\n", null, 59));
    }

    public function test_aktivasi_perlu_kata_sandi_dan_kode_yang_benar(): void
    {
        $this->kirim('siapkan', ['password' => 'salah'])->assertStatus(422);
        $this->kirim('aktifkan', ['kode' => '123456'])->assertStatus(409);

        $kunci = (string) $this->kirim('siapkan', ['password' => 'Sandi-Uji-2027'])->assertOk()->json('data.kunci');
        $repo = new DuaLangkahRepository;
        $this->assertFalse($repo->aktif(1), 'Belum aktif sebelum dikonfirmasi.');
        $tersimpan = (string) Database::pdo()->query('SELECT totp_rahasia FROM users WHERE id = 1')->fetchColumn();
        $this->assertStringNotContainsString($kunci, $tersimpan, 'Kunci wajib terenkripsi.');

        $pemulihan = $this->kirim('aktifkan', ['kode' => Totp::kode($kunci, intdiv(time(), 30))])->assertOk()->json('data.kode_pemulihan');
        $this->assertCount(DuaLangkahRepository::JUMLAH_PEMULIHAN, $pemulihan);
        $this->assertTrue($repo->aktif(1));
        $this->kirim('siapkan', ['password' => 'Sandi-Uji-2027'])->assertStatus(409);

        $log = (string) json_encode(Database::pdo()->query('SELECT * FROM audit_log')->fetchAll());
        $this->assertStringNotContainsString($kunci, $log);
        $this->assertStringNotContainsString($pemulihan[0], $log);
    }

    public function test_setiap_kode_hanya_berlaku_sekali(): void
    {
        $repo = new DuaLangkahRepository;
        $kunci = $repo->siapkan(1);
        $langkah = intdiv(time(), 30);
        $pemulihan = $repo->aktifkan(1, Totp::kode($kunci, $langkah - 1));

        $kode = Totp::kode($kunci, $langkah);
        $this->assertTrue($repo->verifikasi(1, $kode));
        $this->assertFalse($repo->verifikasi(1, $kode), 'Kode yang sudah dipakai harus ditolak.');

        $this->assertTrue($repo->verifikasi(1, strtoupper($pemulihan[0])));
        $this->assertFalse($repo->verifikasi(1, $pemulihan[0]), 'Kode pemulihan yang sudah dipakai harus ditolak.');
        $this->assertSame(DuaLangkahRepository::JUMLAH_PEMULIHAN - 1, $repo->status(1)['sisa_pemulihan']);
        $this->assertFalse($repo->verifikasi(1, ''));
    }

    public function test_mematikan_perlu_kata_sandi_dan_kode(): void
    {
        $repo = new DuaLangkahRepository;
        $kunci = $repo->siapkan(1);
        $pemulihan = $repo->aktifkan(1, Totp::kode($kunci, intdiv(time(), 30)));

        $this->kirim('matikan', ['password' => 'salah', 'kode' => $pemulihan[0]])->assertStatus(422);
        $this->kirim('matikan', ['password' => 'Sandi-Uji-2027', 'kode' => '000000x'])->assertStatus(422);
        $this->assertTrue($repo->aktif(1));
        $this->kirim('matikan', ['password' => 'Sandi-Uji-2027', 'kode' => $pemulihan[0]])->assertOk();
        $this->assertFalse($repo->aktif(1));
    }

    public function test_header_keamanan_dan_cache(): void
    {
        $halaman = $this->get('/');
        $csp = (string) $halaman->headers->get('Content-Security-Policy');
        foreach (["object-src 'none'", "base-uri 'self'", "form-action 'self'"] as $aturan) {
            $this->assertStringContainsString($aturan, $csp);
        }
        $halaman->assertHeader('Cross-Origin-Opener-Policy', 'same-origin');
        $this->assertStringContainsString('no-store', (string) $this->getJson('/api/auth/csrf')->headers->get('Cache-Control'));
    }
}
