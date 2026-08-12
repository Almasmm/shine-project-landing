<?php

namespace App\Support;

use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * CSV built for the people who actually open these files: accountants on
 * Russian-locale Excel. That means a UTF-8 BOM (otherwise Cyrillic arrives as
 * mojibake) and a semicolon delimiter (otherwise every row lands in one cell).
 * Rows are streamed, so a year of transactions never has to fit in memory.
 */
class Csv
{
    public const DELIMITER = ';';

    /**
     * @param  array<int, string>  $headers
     * @param  iterable<int, array<int, mixed>>|\Closure  $rows  rows, or a closure yielding them
     */
    public static function stream(string $filename, array $headers, iterable|\Closure $rows): StreamedResponse
    {
        $callback = function () use ($headers, $rows) {
            $out = fopen('php://output', 'w');

            // BOM first: Excel sniffs it to pick UTF-8.
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, $headers, self::DELIMITER);

            $source = $rows instanceof \Closure ? $rows() : $rows;
            foreach ($source as $row) {
                fputcsv($out, array_map(self::cell(...), $row), self::DELIMITER);
                // Keep memory flat on large exports.
                if (connection_aborted()) {
                    break;
                }
            }

            fclose($out);
        };

        return response()->streamDownload($callback, self::sanitizeFilename($filename), [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store, no-cache',
        ]);
    }

    /**
     * Normalise one value. Decimals keep a comma separator so Excel treats them
     * as numbers under a Russian locale; a leading =/+/-/@ is neutralised so a
     * crafted supplier name cannot become a formula when the file is opened.
     */
    private static function cell(mixed $value): string
    {
        if ($value === null || $value === '') {
            return '';
        }

        if (is_bool($value)) {
            return $value ? 'да' : 'нет';
        }

        if (is_float($value) || is_int($value)) {
            return str_replace('.', ',', (string) round((float) $value, 2));
        }

        $string = (string) $value;

        if (preg_match('/^[=+\-@]/', $string)) {
            return "'".$string;
        }

        return $string;
    }

    private static function sanitizeFilename(string $name): string
    {
        $name = preg_replace('/[^A-Za-z0-9._-]/', '-', $name) ?? 'export';

        return trim($name, '-') ?: 'export.csv';
    }
}
