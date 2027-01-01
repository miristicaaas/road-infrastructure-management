<?php

declare(strict_types=1);

use App\Http\Controllers\PemeliharaanReportController;
use Illuminate\Support\Facades\Route;

Route::get('/', static fn () => view('app'));
Route::get('/index.html', static fn () => view('app'));

Route::get('/laporan/pemeliharaan', [PemeliharaanReportController::class, 'rekap']);
Route::get('/laporan/pemeliharaan/{id}', [PemeliharaanReportController::class, 'detail'])->whereNumber('id');
