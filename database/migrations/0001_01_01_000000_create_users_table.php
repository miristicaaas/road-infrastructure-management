<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel `users` SI-JALAN TIDAK dibuat lewat migration Laravel: strukturnya
 * (username, password_hash, role ENUM, password_version, dst.) berasal dari
 * database/sql/schema.sql dan migration SQL di database/sql/migrations.
 * Lihat docs/MIGRASI.md.
 *
 * Migration ini hanya menyiapkan tabel `sessions` untuk opsi SESSION_DRIVER=database.
 * Nama berkas dipertahankan agar riwayat tabel `migrations` tetap konsisten.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sessions')) {
            return;
        }

        Schema::create('sessions', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->unsignedInteger('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sessions');
    }
};
