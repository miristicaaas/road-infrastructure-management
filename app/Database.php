<?php

declare(strict_types=1);

namespace App;

use Illuminate\Support\Facades\DB;
use PDO;

/**
 * Jembatan PDO yang memakai koneksi database terkelola Laravel (DB::connection()).
 */
final class Database
{
    private static ?PDO $configured = null;

    public static function pdo(): PDO
    {
        $pdo = DB::connection()->getPdo();
        if (self::$configured !== $pdo) {
            $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
            $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
            $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
            self::$configured = $pdo;
        }

        return $pdo;
    }
}
