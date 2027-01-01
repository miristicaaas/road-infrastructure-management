<?php

declare(strict_types=1);

namespace App;

final class Config
{
    public const DEFAULT_IMPORT_MAX_ROWS = 2000;

    public static function get(string $key): mixed
    {
        return match ($key) {
            'debug' => (bool) config('app.debug', false),
            'import_max_rows' => self::importMaxRows(),
            'db' => [
                'host' => (string) config('database.connections.mysql.host', '127.0.0.1'),
                'port' => (string) config('database.connections.mysql.port', '3306'),
                'name' => (string) config('database.connections.mysql.database', 'sijalan'),
                'user' => (string) config('database.connections.mysql.username', 'root'),
                'pass' => (string) config('database.connections.mysql.password', ''),
            ],
            default => config("sijalan.{$key}"),
        };
    }

    public static function importMaxRows(): int
    {
        return (int) config('sijalan.import_max_rows', self::DEFAULT_IMPORT_MAX_ROWS);
    }
}
