<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Memecah isi berkas SQL menjadi daftar pernyataan yang aman terhadap:
 * - komentar baris (-- ... dan # ...)
 * - komentar blok, sambil mempertahankan komentar kondisional MySQL (/*! ... *\/)
 * - string kutip tunggal, kutip ganda, dan backtick yang mungkin berisi titik koma.
 */
final class SqlStatementSplitter
{
    /** @return list<string> */
    public static function split(string $sql): array
    {
        $sql = preg_replace('/^\xEF\xBB\xBF/', '', $sql) ?? $sql;
        $len = strlen($sql);
        $statements = [];
        $buf = '';
        $quote = null;

        for ($i = 0; $i < $len; $i++) {
            $ch = $sql[$i];
            $next = $i + 1 < $len ? $sql[$i + 1] : '';

            if ($quote !== null) {
                $buf .= $ch;
                if ($quote !== '`' && $ch === '\\' && $i + 1 < $len) {
                    $buf .= $sql[++$i];

                    continue;
                }
                if ($ch === $quote) {
                    if ($next === $quote) {
                        $buf .= $sql[++$i];
                    } else {
                        $quote = null;
                    }
                }

                continue;
            }

            // Komentar baris: -- diikuti spasi/tab/baris baru/EOF
            if ($ch === '-' && $next === '-') {
                $after = $i + 2 < $len ? $sql[$i + 2] : '';
                if ($after === '' || $after === ' ' || $after === "\t" || $after === "\r" || $after === "\n") {
                    $nl = strpos($sql, "\n", $i + 2);
                    $i = $nl === false ? $len : $nl;
                    $buf .= "\n";

                    continue;
                }
            }

            // Komentar baris: #
            if ($ch === '#') {
                $nl = strpos($sql, "\n", $i + 1);
                $i = $nl === false ? $len : $nl;
                $buf .= "\n";

                continue;
            }

            // Komentar blok: /* ... */ (kecuali komentar kondisional /*! ... */)
            if ($ch === '/' && $next === '*') {
                $third = $i + 2 < $len ? $sql[$i + 2] : '';
                if ($third !== '!') {
                    $end = strpos($sql, '*/', $i + 2);
                    $i = $end === false ? $len : $end + 1;
                    $buf .= ' ';

                    continue;
                }
            }

            if ($ch === "'" || $ch === '"' || $ch === '`') {
                $quote = $ch;
                $buf .= $ch;

                continue;
            }

            if ($ch === ';') {
                $trimmed = trim($buf);
                if ($trimmed !== '') {
                    $statements[] = $trimmed;
                }
                $buf = '';

                continue;
            }

            $buf .= $ch;
        }

        $trimmed = trim($buf);
        if ($trimmed !== '') {
            $statements[] = $trimmed;
        }

        return $statements;
    }
}
