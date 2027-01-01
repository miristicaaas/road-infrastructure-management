<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Database;
use App\Support\SqlStatementSplitter;
use Illuminate\Console\Command;
use PDO;
use Throwable;

/**
 * Penjalan migration SQL SI-JALAN (pengganti scripts/migrate.php versi lama).
 *
 * - Membaca berkas *.sql di database/sql/migrations/ sesuai urutan nama (folder down/ diabaikan).
 * - Mencatat migration terpasang di tabel schema_migrations.
 * - Database lama yang menjalankan 001–004 secara manual dideteksi lalu dicatat otomatis.
 *
 * DDL MySQL/MariaDB melakukan commit implisit, jadi selalu buat backup sebelum menjalankan.
 */
final class MigrateSqlCommand extends Command
{
    protected $signature = 'sijalan:migrate-sql
        {--status : Tampilkan status migration tanpa mengubah database}
        {--force : Jalankan tanpa konfirmasi (untuk skrip otomatis)}';

    protected $description = 'Menerapkan migration SQL SI-JALAN (database/sql/migrations) yang belum terpasang';

    public function handle(): int
    {
        $pdo = Database::pdo();
        $statusOnly = (bool) $this->option('status');

        $files = glob(database_path('sql/migrations').'/*.sql') ?: [];
        sort($files);
        if ($files === []) {
            $this->warn('Tidak ada berkas migration di database/sql/migrations/.');

            return self::SUCCESS;
        }

        if (! $this->tableExists($pdo, 'users')) {
            $this->error('Tabel inti belum ada. Impor database/sql/schema.sql terlebih dahulu (lihat docs/MIGRASI.md).');

            return self::FAILURE;
        }

        $hasTracking = $this->tableExists($pdo, 'schema_migrations');
        $applied = [];
        if ($hasTracking) {
            foreach ($pdo->query('SELECT migration, applied_at FROM schema_migrations ORDER BY migration')->fetchAll() as $row) {
                $applied[$row['migration']] = $row['applied_at'];
            }
        }

        if ($statusOnly) {
            $this->line('Status migration SQL:');
            foreach ($files as $file) {
                $name = basename($file);
                if (isset($applied[$name])) {
                    $this->line("  [TERPASANG]  {$name} ({$applied[$name]})");
                } elseif ($this->isLegacyAlreadyPresent($pdo, $name)) {
                    $this->line("  [TERDETEKSI] {$name} (sudah ada di skema, belum tercatat)");
                } else {
                    $this->line("  [TERTUNDA]   {$name}");
                }
            }

            return self::SUCCESS;
        }

        $pending = array_filter($files, static fn (string $f): bool => ! isset($applied[basename($f)]));
        if ($pending === []) {
            $this->info('Semua migration SQL sudah terpasang.');

            return self::SUCCESS;
        }

        if (! $this->option('force') && ! $this->confirm(
            'Pastikan backup database (mysqldump) sudah dibuat. Lanjutkan menerapkan '.count($pending).' migration?',
        )) {
            $this->warn('Dibatalkan.');

            return self::FAILURE;
        }

        if (! $hasTracking) {
            $pdo->exec(
                'CREATE TABLE IF NOT EXISTS schema_migrations (
                    migration  VARCHAR(100) NOT NULL PRIMARY KEY,
                    applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
            );
        }

        $record = $pdo->prepare('INSERT INTO schema_migrations (migration) VALUES (?)');
        $ran = 0;
        $baselined = 0;

        foreach ($pending as $file) {
            $name = basename($file);

            if ($this->isLegacyAlreadyPresent($pdo, $name)) {
                $record->execute([$name]);
                $this->line("  CATAT    {$name} (sudah terpasang sebelumnya)");
                $baselined++;

                continue;
            }

            $sql = file_get_contents($file);
            if ($sql === false) {
                $this->error("  GAGAL    {$name}: berkas tidak dapat dibaca.");

                return self::FAILURE;
            }

            $statements = SqlStatementSplitter::split($sql);
            $this->output->write("  TERAPKAN {$name} (".count($statements).' pernyataan) ... ');

            foreach ($statements as $idx => $stmt) {
                if ($this->shouldSkipPartiallyApplied($pdo, $name, $stmt)) {
                    continue;
                }
                try {
                    $pdo->exec($stmt);
                } catch (Throwable $e) {
                    $this->line('GAGAL');
                    $this->error("  Error pada {$name} pernyataan #".($idx + 1).": {$e->getMessage()}");
                    $this->error('  DDL MySQL tidak otomatis di-rollback. Periksa kondisi tabel atau pulihkan dari backup.');

                    return self::FAILURE;
                }
            }

            $record->execute([$name]);
            $this->line('OK');
            $ran++;
        }

        $this->info("Selesai. Diterapkan: {$ran}, dicatat otomatis: {$baselined}.");

        return self::SUCCESS;
    }

    private function tableExists(PDO $pdo, string $table): bool
    {
        $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
        $st->execute([$table]);

        return (int) $st->fetchColumn() > 0;
    }

    private function columnExists(PDO $pdo, string $table, string $column): bool
    {
        $st = $pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?'
        );
        $st->execute([$table, $column]);

        return (int) $st->fetchColumn() > 0;
    }

    /** Migration 001–004 mungkin sudah dijalankan manual sebelum schema_migrations ada. */
    private function isLegacyAlreadyPresent(PDO $pdo, string $name): bool
    {
        return match ($name) {
            '001_login_attempts.sql' => $this->tableExists($pdo, 'login_attempts'),
            '002_audit_log.sql' => $this->tableExists($pdo, 'audit_log'),
            '003_jembatan_tahunan.sql' => $this->tableExists($pdo, 'jembatan_tahunan') && (
                (int) $pdo->query('SELECT COUNT(*) FROM jembatan_tahunan')->fetchColumn() > 0
                || (int) $pdo->query('SELECT COUNT(*) FROM jembatan')->fetchColumn() === 0
            ),
            '004_riwayat_trotoar.sql' => $this->tableExists($pdo, 'riwayat') && $this->columnExists($pdo, 'riwayat', 'trotoar_tahun'),
            default => false,
        };
    }

    /** Melewati DDL 005/009/011/012/013 yang sempat diterapkan sebagian pada percobaan sebelumnya. */
    private function shouldSkipPartiallyApplied(PDO $pdo, string $name, string $stmt): bool
    {
        if ($name === '005_roles_dan_akun.sql') {
            if (preg_match('/^ALTER\s+TABLE\s+`?audit_log`?\b/i', $stmt) === 1) {
                return $this->columnExists($pdo, 'audit_log', 'role') && $this->columnExists($pdo, 'audit_log', 'hasil');
            }
            if (preg_match('/^ALTER\s+TABLE\s+`?users`?\b/i', $stmt) === 1) {
                return $this->columnExists($pdo, 'users', 'password_version');
            }
        }
        if ($name === '009_kunci_tahun_dan_kondisi_trotoar.sql') {
            if (preg_match('/^ALTER\s+TABLE\s+`?tahun_inventaris`?\b/i', $stmt) === 1) {
                return $this->columnExists($pdo, 'tahun_inventaris', 'terkunci');
            }
            if (preg_match('/^ALTER\s+TABLE\s+`?trotoar`?\b/i', $stmt) === 1) {
                return $this->columnExists($pdo, 'trotoar', 'kondisi');
            }
        }
        if ($name === '011_galeri_foto_kegiatan.sql' && preg_match('/^ALTER\s+TABLE\s+`?riwayat`?\b/i', $stmt) === 1) {
            return $this->columnExists($pdo, 'riwayat', 'mode_foto');
        }
        if ($name === '013_verifikasi_dua_langkah.sql') {
            return preg_match('/^ALTER\s+TABLE\s+`?users`?\b/i', $stmt) === 1
                ? $this->columnExists($pdo, 'users', 'totp_rahasia')
                : $this->columnExists($pdo, 'login_attempts', 'jenis');
        }
        if ($name === '012_efek_kondisi_kegiatan.sql') {
            return $this->columnExists($pdo, 'riwayat', 'efek_kondisi');
        }

        return false;
    }
}
