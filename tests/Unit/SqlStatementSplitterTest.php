<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\SqlStatementSplitter;
use PHPUnit\Framework\TestCase;

final class SqlStatementSplitterTest extends TestCase
{
    public function test_splits_statements_and_ignores_comments(): void
    {
        $sql = "-- komentar; tidak dipecah\nCREATE TABLE a (id INT);\n# komentar lain;\n/* blok; */ INSERT INTO a VALUES (1);";

        $this->assertSame(
            ['CREATE TABLE a (id INT)', 'INSERT INTO a VALUES (1)'],
            array_map(static fn (string $s): string => (string) preg_replace('/\s+/', ' ', $s), SqlStatementSplitter::split($sql)),
        );
    }

    public function test_keeps_semicolons_inside_quotes_and_conditional_comments(): void
    {
        $sql = "INSERT INTO t VALUES ('a;b', \"c;d\", 'it''s;'); /*!40101 SET NAMES utf8mb4 */; SELECT `x;y` FROM t";

        $parts = SqlStatementSplitter::split($sql);

        $this->assertCount(3, $parts);
        $this->assertSame("INSERT INTO t VALUES ('a;b', \"c;d\", 'it''s;')", $parts[0]);
        $this->assertSame('/*!40101 SET NAMES utf8mb4 */', $parts[1]);
        $this->assertSame('SELECT `x;y` FROM t', $parts[2]);
    }

    public function test_real_migration_files_parse(): void
    {
        foreach (glob(dirname(__DIR__, 2).'/database/sql/migrations/*.sql') ?: [] as $file) {
            $this->assertNotEmpty(SqlStatementSplitter::split((string) file_get_contents($file)), basename($file));
        }
    }
}
