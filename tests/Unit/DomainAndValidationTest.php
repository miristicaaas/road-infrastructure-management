<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\AuditLog;
use App\Auth;
use App\Domain\DashboardStats;
use App\Domain\KondisiJembatan;
use App\Domain\PemeliharaanSync;
use App\Domain\UserPolicy;
use App\Http\Controllers\AuditController;
use App\Http\Controllers\DataTransferController;
use App\Http\Controllers\TrotoarController;
use App\HttpException;
use App\Repository\PengaturanRepository;
use App\Validation\DokumenValidator;
use App\Validation\ImportNormalizer;
use App\Validation\JembatanValidator;
use App\Validation\PengaturanValidator;
use App\Validation\RiwayatValidator;
use App\Validation\RuasValidator;
use App\Validation\TahunValidator;
use App\Validation\TrotoarValidator;
use App\Validation\UserValidator;
use Tests\TestCase;

final class DomainAndValidationTest extends TestCase
{
    public function test_ruas_and_jembatan_validators(): void
    {
        $ruas = RuasValidator::validate([
            'nama' => 'Jl. Ahmad Yani',
            'kecamatan' => 'Contoh Selatan',
            'akses' => 'N',
            'panjang' => 2.5,
            'lebar' => 14.0,
            'perkerasan' => [2.5, 0, 0, 0, 0],
            'kondisi' => [2.0, 0.5, 0, 0],
            'lhr' => '15000',
            'keterangan' => '',
            'maps_url' => '',
            'lat' => -0.05,
            'lng' => 106.84,
        ]);
        $this->assertSame('Jl. Ahmad Yani', $ruas['nama']);
        $this->assertSame(2.5, $ruas['panjang']);

        $jbt = JembatanValidator::validate([
            'nama' => 'Jembatan Kapuas',
            'ruas_id' => 11,
            'kecamatan' => 'Contoh Kota',
            'panjang' => 24.5,
            'lebar' => 7.0,
            'bentang' => 2,
            'tipe' => ['G', 'A', 'T', 'TA'],
            'kondisi' => [0, 1, 1, 2],
            'maps_url' => '',
            'lat' => -6.20,
            'lng' => 106.83,
        ]);
        $this->assertSame(2, KondisiJembatan::nilai($jbt['kondisi']));
        $this->assertSame('Sedang', KondisiJembatan::status($jbt['kondisi']));
    }

    public function test_jembatan_import_normalizer_accepts_text_and_numeric_kondisi(): void
    {
        $this->assertSame(0, ImportNormalizer::parseJembatanKondisi('Baik'));
        $this->assertSame(1, ImportNormalizer::parseJembatanKondisi('Sedang'));
        $this->assertSame(2, ImportNormalizer::parseJembatanKondisi('2 Sedang'));
        $this->assertSame(3, ImportNormalizer::parseJembatanKondisi('Rusak Ringan'));
        $this->assertSame(4, ImportNormalizer::parseJembatanKondisi('Rusak Berat'));
        $this->assertSame(4, ImportNormalizer::parseJembatanKondisi('RusakBerat'));
        $this->assertSame(5, ImportNormalizer::parseJembatanKondisi('Runtuh'));
        $this->assertSame(3, ImportNormalizer::parseJembatanKondisi(3));
        $this->assertNull(ImportNormalizer::parseJembatanKondisi('Bocor'));

        $res = ImportNormalizer::validateJembatan([
            'nama' => 'Kenanga Baru',
            'ruas_id' => '375',
            'kecamatan' => 'Contoh Utara',
            'panjang' => '12',
            'lebar' => '7',
            'bentang' => '3',
            'tipe' => ['Gelagar', 'Cap', 'Tiang Pancang', 'Beton Bertulang'],
            'kondisi' => ['Sedang', 'Rusak Ringan', 'RusakBerat', 'Baik'],
            'tipe_struktur' => 'Kayu Beton',
            'sta' => '0+130',
            'lat' => '-6.00463',
            'lng' => '106.86482',
        ]);
        $this->assertSame([1, 3, 4, 0], $res['data']['kondisi']);
        $this->assertSame(375, $res['data']['ruas_id']);
        $this->assertSame(-6.00463, $res['data']['lat']);
        $this->assertNotEmpty($res['warnings']);
    }

    public function test_trotoar_validator_and_import_kondisi(): void
    {
        $defaultBaik = TrotoarValidator::validate([
            'tahun' => 2026,
            'no' => 1,
            'jalan' => 'Jl. Gajah Mada',
            'kecamatan' => 'Contoh Selatan',
            'kegiatan' => 'Pembangunan Trotoar',
            'panjang' => 120.5,
            'lebar' => '2 m',
        ]);
        $this->assertSame(0, $defaultBaik['kondisi']);

        $impLabel = ImportNormalizer::validateTrotoar([
            'tahun' => '2026',
            'no' => '2',
            'jalan' => 'Jl. Merdeka',
            'kecamatan' => 'Contoh Kota',
            'kegiatan' => 'Perbaikan Trotoar',
            'kondisi' => 'Rusak Ringan',
        ]);
        $this->assertSame(2, $impLabel['data']['kondisi']);
        // Label baku (seperti hasil Ekspor Excel) dibaca tanpa peringatan agar ekspor-impor ulang bersih.
        $this->assertSame([], array_filter($impLabel['warnings'], fn (array $w) => $w['field'] === 'kondisi'));

        $impSingkatan = ImportNormalizer::validateTrotoar([
            'tahun' => '2026',
            'no' => '2',
            'jalan' => 'Jl. Merdeka',
            'kecamatan' => 'Contoh Kota',
            'kegiatan' => 'Perbaikan Trotoar',
            'kondisi' => 'RR',
        ]);
        $this->assertSame(2, $impSingkatan['data']['kondisi']);
        $this->assertNotEmpty(array_filter($impSingkatan['warnings'], fn (array $w) => $w['field'] === 'kondisi'));

        $this->expectException(HttpException::class);
        TrotoarValidator::validate([
            'tahun' => 2026,
            'no' => 3,
            'jalan' => 'Jl. Merdeka',
            'kecamatan' => 'Contoh Kota',
            'kegiatan' => 'Uji',
            'kondisi' => 4,
        ]);
    }

    public function test_trotoar_extract_from_kegiatan_for_rekap_template(): void
    {
        $cases = [
            [
                'Pembangunan Trotoar Jl. Letjend MT. Haryono - Anggrek Kec. Contoh Selatan (Lanjutan)',
                'Jl. Letjend MT. Haryono - Anggrek',
                'Contoh Selatan',
            ],
            [
                'Pembangunan Trotoar Jl. Teuku Umar Kec. Contoh Kota (Lanjutan)',
                'Jl. Teuku Umar',
                'Contoh Kota',
            ],
            [
                'Pembangunan Trotoar Jl. Melati Raya II Kec. Contoh Tenggara (APBD-P)',
                'Jl. Melati Raya II',
                'Contoh Tenggara',
            ],
            [
                'Pembangunan Trotoar Jl. Gajah Mada Kec. Contoh Selatan (Lanjutan)',
                'Jl. Gajah Mada',
                'Contoh Selatan',
            ],
            [
                'Pembangunan Trotoar Jl. Jenderal Ahmad Yani Kec. Contoh Selatan (Lanjutan)',
                'Jl. Jenderal Ahmad Yani',
                'Contoh Selatan',
            ],
            [
                'Pembangunan Trotoar Jl. Letjend MT. Haryono Kec. Contoh Selatan (Lanjutan)',
                'Jl. Letjend MT. Haryono',
                'Contoh Selatan',
            ],
            [
                'Pembangunan Trotoar Jl. Sutan Syahrir Kec. Contoh Kota',
                'Jl. Sutan Syahrir',
                'Contoh Kota',
            ],
            [
                'Pembangunan Trotoar Jl. Melati Raya II (APBD-P) Lanjutan Kec. Contoh Tenggara',
                'Jl. Melati Raya II',
                'Contoh Tenggara',
            ],
        ];

        foreach ($cases as [$kegiatan, $expectedJalan, $expectedKec]) {
            $parsed = ImportNormalizer::extractTrotoarFromKegiatan($kegiatan);
            $this->assertSame($expectedJalan, $parsed['jalan'], "Jalan mismatch untuk: $kegiatan");
            $this->assertSame($expectedKec, $parsed['kecamatan'], "Kecamatan mismatch untuk: $kegiatan");
        }

        $validated = ImportNormalizer::validateTrotoar([
            'tahun' => '2026',
            'no' => '5',
            'kegiatan' => 'Pembangunan Trotoar Jl. Melati Raya II (APBD-P) Lanjutan Kec. Contoh Tenggara',
            'panjang' => '',
            'lebar' => '',
        ]);
        $this->assertSame('Jl. Melati Raya II', $validated['data']['jalan']);
        $this->assertSame('Contoh Tenggara', $validated['data']['kecamatan']);
        $this->assertNull($validated['data']['panjang']);
        $this->assertSame('', $validated['data']['lebar']);
        $this->assertSame(0, $validated['data']['kondisi']);
    }

    public function test_tahun_lock_and_create_validation(): void
    {
        $this->assertTrue(TahunValidator::validateLock(['terkunci' => true]));
        $this->assertFalse(TahunValidator::validateLock(['terkunci' => false]));

        $created = TahunValidator::validateCreate([
            'tahun' => 2030,
            'keterangan' => 'Rencana 2030',
        ]);
        $this->assertSame(2030, $created['tahun']);
        $this->assertFalse($created['copy_ruas']);

        $this->expectException(HttpException::class);
        TahunValidator::validateLock(['terkunci' => 'ya']);
    }

    public function test_tahun_purge_validation(): void
    {
        $all = TahunValidator::validatePurge(2028, ['confirm_tahun' => 2028]);
        $this->assertSame(['ruas', 'jembatan', 'trotoar', 'riwayat'], $all['modules']);
        $this->assertFalse($all['hapus_tahun']);
        $this->assertFalse($all['hapus_dokumen_terkait']);

        $partial = TahunValidator::validatePurge(2028, [
            'confirm_tahun' => '2028',
            'modules' => ['jembatan', 'ruas', 'jembatan'],
            'hapus_tahun' => false,
            'hapus_dokumen_terkait' => true,
        ]);
        $this->assertSame(['jembatan', 'ruas'], $partial['modules']);
        $this->assertTrue($partial['hapus_dokumen_terkait']);

        try {
            TahunValidator::validatePurge(2028, ['confirm_tahun' => 2027, 'modules' => ['ruas']]);
            $this->fail('Seharusnya menolak confirm_tahun yang tidak cocok.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->status);
            $this->assertArrayHasKey('confirm_tahun', $e->details);
        }

        try {
            TahunValidator::validatePurge(2028, ['confirm_tahun' => 2028, 'modules' => []]);
            $this->fail('Seharusnya menolak modul kosong bila hapus_tahun false.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->status);
            $this->assertArrayHasKey('modules', $e->details);
        }

        try {
            TahunValidator::validatePurge(2028, ['confirm_tahun' => 2028, 'modules' => ['tidak_ada']]);
            $this->fail('Seharusnya menolak nama modul yang tidak dikenal.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->status);
            $this->assertArrayHasKey('modules', $e->details);
        }
    }

    public function test_pemeliharaan_sync_for_ruas_jembatan_and_trotoar(): void
    {
        $syncRuas = PemeliharaanSync::applyRuasCondition([0.2, 0.3, 0.3, 0.2], 1.0, 0.4, 3, 0);
        $this->assertTrue($syncRuas['changed']);
        $this->assertSame([0.6, 0.3, 0.1, 0.0], $syncRuas['kondisi']);

        // Kondisi asal pulih persis walau km yang ditangani diambil dari beberapa kondisi sekaligus.
        $awalRuas = [0.2, 0.3, 0.3, 0.2];
        $revertRuas = PemeliharaanSync::revertRuasCondition($syncRuas['kondisi'], 1.0, $awalRuas, $syncRuas['kondisi']);
        $this->assertTrue($revertRuas['changed']);
        $this->assertSame($awalRuas, $revertRuas['kondisi']);

        // Sudah ada kegiatan lain setelahnya (0,3 km sedang menjadi baik): hanya bagian kegiatan ini yang kembali.
        $revertTumpuk = PemeliharaanSync::revertRuasCondition([0.9, 0.0, 0.1, 0.0], 1.0, $awalRuas, $syncRuas['kondisi']);
        $this->assertSame([0.5, 0.0, 0.3, 0.2], $revertTumpuk['kondisi']);

        // Km pada kondisi tujuan sudah habis dipindahkan pengguna: tidak ada yang dikembalikan.
        $this->assertFalse(PemeliharaanSync::revertRuasCondition([0.0, 1.0, 0.0, 0.0], 1.0, $awalRuas, $syncRuas['kondisi'])['changed']);

        $syncJbtAll = PemeliharaanSync::applyJembatanCondition([2, 3, 1, 3], 3, 1, null);
        $this->assertSame([1, 1, 1, 1], $syncJbtAll['kondisi']);

        $syncJbtPartial = PemeliharaanSync::applyJembatanCondition([2, 3, 1, 3], 3, 0, [1, 3]);
        $this->assertSame([2, 0, 1, 0], $syncJbtPartial['kondisi']);

        // Hanya lantai yang diperbaiki, jadi hanya lantai yang kembali rusak.
        $revertJbt = PemeliharaanSync::revertJembatanCondition([0, 0, 0, 0], [0, 0, 0, 3], [0, 0, 0, 0]);
        $this->assertSame([0, 0, 0, 3], $revertJbt['kondisi']);
        $this->assertFalse(PemeliharaanSync::revertJembatanCondition([0, 0, 0, 2], [0, 0, 0, 3], [0, 0, 0, 0])['changed']);

        $syncTr = PemeliharaanSync::applyTrotoarUpdate(
            ['jalan' => 'Jl. Merdeka', 'kecamatan' => 'Contoh Kota', 'kegiatan' => 'Lama', 'nilai' => 0, 'pelaksana' => '', 'panjang' => 100.0, 'lebar' => '2 m', 'kondisi' => 2],
            ['jenis' => 'Rehabilitasi Trotoar', 'nilai' => 250000000, 'kontraktor' => 'CV Karya', 'kondisi_sebelum' => 2, 'kondisi_sesudah' => 0],
        );
        $this->assertTrue($syncTr['changed']);
        $this->assertSame(0, $syncTr['data']['kondisi']);
        $this->assertSame('CV Karya', $syncTr['data']['pelaksana']);

        $revertTr = PemeliharaanSync::revertTrotoarCondition($syncTr['data'], 2, 0);
        $this->assertTrue($revertTr['changed']);
        $this->assertSame(2, $revertTr['data']['kondisi']);

        $baseRiw = ['objek' => 'ruas', 'ref' => '11', 'tahun' => 2026, 'panjang' => 0.4, 'kondisi_sebelum' => 3, 'kondisi_sesudah' => 0, 'uraian' => 'A'];
        $this->assertFalse(PemeliharaanSync::hasSyncChanges($baseRiw, array_replace($baseRiw, ['uraian' => 'B'])));
        $this->assertTrue(PemeliharaanSync::hasSyncChanges($baseRiw, array_replace($baseRiw, ['panjang' => 0.6])));
    }

    public function test_dashboard_stats_ruas_jembatan_and_trotoar(): void
    {
        $jbt = DashboardStats::summarizeJembatan([
            ['kecamatan' => 'Contoh Kota', 'kondisi' => [0, 0, 0, 0], 'lat' => -6.20, 'lng' => 106.83, 'ruas_id' => 11],
            ['kecamatan' => 'Contoh Selatan', 'kondisi' => [0, 3, 1, 2], 'lat' => null, 'lng' => null, 'ruas_id' => null],
        ]);
        $this->assertSame(2, $jbt['jumlah']);
        $this->assertSame(1, $jbt['baik']);
        $this->assertSame(1, $jbt['rusak_total']);
        $this->assertArrayNotHasKey('mantap_pct', $jbt);

        $tr = DashboardStats::summarizeTrotoar([
            ['tahun' => 2026, 'no' => 1, 'kecamatan' => 'Contoh Kota', 'panjang' => 100.0, 'kondisi' => 0],
            ['tahun' => 2026, 'no' => 2, 'kecamatan' => 'Contoh Selatan', 'panjang' => 50.0, 'kondisi' => 1],
            ['tahun' => 2026, 'no' => 3, 'kecamatan' => 'Contoh Utara', 'panjang' => 30.0, 'kondisi' => 2],
            ['tahun' => 2026, 'no' => 4, 'kecamatan' => 'Contoh Timur', 'panjang' => null],
        ]);
        $this->assertSame([2, 1, 1, 0], $tr['kondisi_counts']);
        $this->assertSame(2, $tr['baik']);
        $this->assertSame(75.0, $tr['mantap_pct']);
    }

    public function test_security_policies_validators_and_helpers(): void
    {
        $this->assertTrue(Auth::hasRole('Super Admin', 'Admin'));
        $this->assertTrue(Auth::hasRole('Super Admin', 'Super Admin'));
        $this->assertFalse(Auth::hasRole('Admin', 'Super Admin'));

        $sanitized = AuditLog::sanitize([
            'username' => 'admin',
            'password' => 'rahasia',
            'password_hash' => '$2y$10$xxx',
            'csrf_token' => 'abc',
            'nested' => ['new_password' => '123', 'nama' => 'OK'],
        ]);
        $this->assertSame(['username' => 'admin', 'nested' => ['nama' => 'OK']], $sanitized);

        $this->assertSame(
            '2 jembatan, 3 kegiatan, 1 dokumen',
            TrotoarController::formatBlockingRelations(['jembatan' => 2, 'riwayat' => 3, 'dokumen' => 1]),
        );

        $riw = RiwayatValidator::validate([
            'objek' => 'trotoar', 'ref' => '2026:1', 'tahun' => 2026, 'jenis' => 'Pemeliharaan Trotoar',
            'panjang' => 0, 'nilai' => 100000000, 'lokasi' => '', 'uraian' => '',
            'sumber_dana' => 'APBD', 'kontraktor' => 'CV Karya', 'kondisi_sebelum' => 2, 'kondisi_sesudah' => 0,
        ]);
        $this->assertSame(0, $riw['kondisi_sesudah']);

        $dok = DokumenValidator::validate([
            'objek' => 'ruas', 'ref' => '11', 'kategori' => 'Foto Dokumentasi', 'judul' => 'Foto A',
            'nomor' => '', 'tanggal' => '2026-01-15', 'keterangan' => '', 'url' => 'https://example.com/a.pdf',
        ]);
        $this->assertSame('Foto A', $dok['judul']);

        $peng = PengaturanValidator::validate([
            'nama_instansi' => 'Dinas PUPR Kota Contoh',
            'unit_kerja' => 'BINA MARGA',
            'kota' => 'Kota Contoh',
            'tagline' => 'SI-JALAN',
            'alamat' => '',
            'kontak' => '',
            'footer_laporan' => 'PUPR Contoh',
        ]);
        $this->assertSame('BINA MARGA', $peng['unit_kerja']);

        $userPolicy = UserValidator::validateCreate([
            'username' => 'admin.baru', 'full_name' => 'Admin Baru', 'role' => UserPolicy::ROLE_ADMIN,
            'password' => 'RahasiaKuat1234', 'is_active' => true,
        ]);
        $this->assertSame('admin.baru', $userPolicy['username']);

        $resolved = AuditController::resolveQuery(
            ['id' => 5, 'role' => UserPolicy::ROLE_ADMIN],
            ['pengguna' => 'oranglain', 'page' => '2'],
        );
        $this->assertTrue($resolved['only_self']);
        $this->assertSame(5, $resolved['filter']['user_id']);
        $this->assertFalse($resolved['include_login_attempts']);

        $tally = ['baru' => 0, 'diperbarui' => 0, 'tidak_berubah' => 0];
        DataTransferController::tallyChange($tally, null, ['nama' => 'A'], ['nama']);
        DataTransferController::tallyChange($tally, ['nama' => 'A'], ['nama' => 'A'], ['nama']);
        DataTransferController::tallyChange($tally, ['nama' => 'A'], ['nama' => 'B'], ['nama']);
        $this->assertSame(['baru' => 1, 'diperbarui' => 1, 'tidak_berubah' => 1], $tally);
    }

    public function test_identitas_instansi_dirapikan_untuk_tampilan_dan_kop(): void
    {
        $dinas = 'Dinas Pekerjaan Umum dan Penataan Ruang';
        $isi = ['nama_instansi' => "{$dinas} Kota Contoh", 'kota' => 'Kota Contoh', 'footer_laporan' => "{$dinas} — Bidang Bina Marga"];

        // Kata "Bidang" tidak ditampilkan; isian lain tidak berubah.
        $rapi = PengaturanRepository::rapikanIdentitas([...$isi, 'unit_kerja' => 'Bidang Bina Marga']);
        $this->assertSame('Bina Marga', $rapi['unit_kerja']);
        $this->assertSame('Kota Contoh', $rapi['kota']);
        $this->assertSame("{$dinas} — Bina Marga", $rapi['footer_laporan']);

        // Isian tertukar: nama dinas di unit kerja, unit kerja di kolom kota.
        $tertukar = PengaturanRepository::rapikanIdentitas([...$isi, 'unit_kerja' => $dinas, 'kota' => 'Binamarga']);
        $this->assertSame('Binamarga', $tertukar['unit_kerja']);
        $this->assertSame('Kota Contoh', $tertukar['kota']);

        // Nama dinas terisi dua kali, kota sudah benar.
        $ganda = PengaturanRepository::rapikanIdentitas([...$isi, 'unit_kerja' => $dinas]);
        $this->assertSame('BINA MARGA', $ganda['unit_kerja']);
        $this->assertSame('Kota Contoh', $ganda['kota']);
    }
}
