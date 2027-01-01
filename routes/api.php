<?php

declare(strict_types=1);

use App\Http\Controllers\AuditController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DataTransferController;
use App\Http\Controllers\DokumenController;
use App\Http\Controllers\DuaLangkahController;
use App\Http\Controllers\JembatanController;
use App\Http\Controllers\PengaturanController;
use App\Http\Controllers\RiwayatController;
use App\Http\Controllers\RuasController;
use App\Http\Controllers\SearchController;
use App\Http\Controllers\TahunController;
use App\Http\Controllers\TrotoarController;
use App\Http\Controllers\UserController;
use App\Support\Wilayah;
use Illuminate\Support\Facades\Route;

$bridgePattern = Wilayah::polaKodeJembatan();

// Autentikasi & sesi
Route::prefix('auth')->group(function (): void {
    Route::get('/csrf', [AuthController::class, 'csrf']);
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me'])->middleware('akses:login,ganti-password');
    Route::post('/ganti-password', [AuthController::class, 'changePassword'])->middleware(['akses:login,ganti-password', 'throttle:login']);
    Route::get('/2fa', [DuaLangkahController::class, 'show'])->middleware('akses');
    Route::post('/2fa/siapkan', [DuaLangkahController::class, 'siapkan'])->middleware(['akses', 'throttle:login']);
    Route::post('/2fa/aktifkan', [DuaLangkahController::class, 'aktifkan'])->middleware(['akses', 'throttle:login']);
    Route::post('/2fa/matikan', [DuaLangkahController::class, 'matikan'])->middleware(['akses', 'throttle:login']);
});

// Tahun inventaris; kunci tahun & hapus data tahun khusus Super Admin
Route::prefix('tahun')->group(function (): void {
    Route::get('/', [TahunController::class, 'index'])->middleware('akses');
    Route::post('/', [TahunController::class, 'store'])->middleware('akses:admin');
    Route::post('/kunci-lewat', [TahunController::class, 'lockPastYears'])->middleware('akses:superadmin');
    Route::post('/{year}/kunci', [TahunController::class, 'setLock'])->whereNumber('year')->middleware('akses:superadmin');
    Route::post('/{year}/hapus-data', [TahunController::class, 'purgeYear'])->whereNumber('year')->middleware('akses:superadmin');
});

// Dashboard & pencarian global
Route::get('/dashboard', [DashboardController::class, 'index'])->middleware('akses');
Route::get('/cari', [SearchController::class, 'index'])->middleware('akses');

// Manajemen pengguna (Super Admin)
Route::prefix('pengguna')->middleware('akses:superadmin')->group(function (): void {
    Route::get('/', [UserController::class, 'index']);
    Route::post('/', [UserController::class, 'store']);
    Route::get('/{id}', [UserController::class, 'show'])->whereNumber('id');
    Route::put('/{id}', [UserController::class, 'update'])->whereNumber('id');
    Route::delete('/{id}', [UserController::class, 'destroy'])->whereNumber('id');
    Route::post('/{id}/reset-password', [UserController::class, 'resetPassword'])->whereNumber('id');
    Route::post('/{id}/status', [UserController::class, 'updateStatus'])->whereNumber('id');
});

// Log aktivitas & audit
Route::prefix('audit')->group(function (): void {
    Route::get('/', [AuditController::class, 'index'])->middleware('akses:admin');
    Route::get('/login-gagal', [AuditController::class, 'loginAttempts'])->middleware('akses:superadmin');
    Route::post('/ekspor', [AuditController::class, 'recordExport'])->middleware('akses:admin');
});

// Pengaturan instansi & logo
Route::prefix('pengaturan')->group(function (): void {
    Route::get('/', [PengaturanController::class, 'show'])->middleware('throttle:publik');
    Route::put('/', [PengaturanController::class, 'update'])->middleware('akses:superadmin');
    Route::get('/logo', [PengaturanController::class, 'logo'])->middleware('throttle:publik');
    Route::post('/logo', [PengaturanController::class, 'uploadLogo'])->middleware('akses:superadmin');
});

// Ruas jalan
Route::prefix('ruas')->group(function (): void {
    Route::get('/', [RuasController::class, 'index'])->middleware('akses');
    Route::post('/', [RuasController::class, 'store'])->middleware('akses:admin');
    Route::get('/{id}', [RuasController::class, 'show'])->whereNumber('id')->middleware('akses');
    Route::put('/{id}', [RuasController::class, 'update'])->whereNumber('id')->middleware('akses:admin');
    Route::delete('/{id}', [RuasController::class, 'destroy'])->whereNumber('id')->middleware('akses:admin');
});

// Jembatan
Route::prefix('jembatan')->group(function () use ($bridgePattern): void {
    Route::get('/', [JembatanController::class, 'index'])->middleware('akses');
    Route::post('/', [JembatanController::class, 'store'])->middleware('akses:admin');
    Route::get('/{no}', [JembatanController::class, 'show'])->where('no', $bridgePattern)->middleware('akses');
    Route::put('/{no}', [JembatanController::class, 'update'])->where('no', $bridgePattern)->middleware('akses:admin');
    Route::delete('/{no}', [JembatanController::class, 'destroy'])->where('no', $bridgePattern)->middleware('akses:admin');
});

// Pemeliharaan (endpoint /api/riwayat dipertahankan agar kompatibel dengan frontend & data lama)
Route::prefix('riwayat')->group(function (): void {
    Route::get('/', [RiwayatController::class, 'index'])->middleware('akses');
    Route::post('/', [RiwayatController::class, 'store'])->middleware('akses:admin');
    Route::post('/impor', [RiwayatController::class, 'import'])->middleware('akses:admin');
    Route::get('/{id}', [RiwayatController::class, 'show'])->whereNumber('id')->middleware('akses');
    Route::put('/{id}', [RiwayatController::class, 'update'])->whereNumber('id')->middleware('akses:admin');
    Route::post('/{id}', [RiwayatController::class, 'update'])->whereNumber('id')->middleware('akses:admin');
    Route::delete('/{id}', [RiwayatController::class, 'destroy'])->whereNumber('id')->middleware('akses:admin');
    Route::post('/{id}/foto', [RiwayatController::class, 'storeFoto'])->whereNumber('id')->middleware('akses:admin');
    Route::get('/{id}/foto/{fotoId}', [RiwayatController::class, 'foto'])->whereNumber(['id', 'fotoId'])->middleware('akses');
});

// Dokumen & lampiran
Route::prefix('dokumen')->group(function (): void {
    Route::get('/', [DokumenController::class, 'index'])->middleware('akses');
    Route::post('/', [DokumenController::class, 'store'])->middleware('akses:admin');
    Route::get('/kategori', [DokumenController::class, 'kategori'])->middleware('akses');
    Route::get('/{id}', [DokumenController::class, 'show'])->whereNumber('id')->middleware('akses');
    Route::post('/{id}', [DokumenController::class, 'update'])->whereNumber('id')->middleware('akses:admin');
    Route::delete('/{id}', [DokumenController::class, 'destroy'])->whereNumber('id')->middleware('akses:admin');
    Route::get('/{id}/berkas', [DokumenController::class, 'berkas'])->whereNumber('id')->middleware('akses');
});

// Trotoar
Route::prefix('trotoar')->group(function (): void {
    Route::get('/', [TrotoarController::class, 'index'])->middleware('akses');
    Route::post('/', [TrotoarController::class, 'store'])->middleware('akses:admin');
    Route::get('/{year}/{no}', [TrotoarController::class, 'show'])->whereNumber(['year', 'no'])->middleware('akses');
    Route::put('/{year}/{no}', [TrotoarController::class, 'update'])->whereNumber(['year', 'no'])->middleware('akses:admin');
    Route::delete('/{year}/{no}', [TrotoarController::class, 'destroy'])->whereNumber(['year', 'no'])->middleware('akses:admin');
});

// Impor massal Excel / CSV
Route::prefix('impor')->middleware('akses:admin')->group(function (): void {
    Route::post('/ruas', [DataTransferController::class, 'importRuas']);
    Route::post('/jembatan', [DataTransferController::class, 'importJembatan']);
    Route::post('/trotoar', [DataTransferController::class, 'importTrotoar']);
    Route::post('/riwayat', [DataTransferController::class, 'importRiwayat']);
});
