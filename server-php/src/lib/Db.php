<?php
declare(strict_types=1);

namespace App;

use PDO;

/**
 * One PDO connection per request. query() takes ? placeholders like mysql2:
 * an array value expands to "?, ?, ?" (for IN lists), ints are bound as ints
 * (so LIMIT ? works) and booleans as 1/0.
 */
final class Db
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo) return self::$pdo;
        $c = Config::get('db');
        $pdo = new PDO(
            "mysql:host={$c['host']};port={$c['port']};dbname={$c['name']};charset=utf8mb4",
            $c['user'], $c['password'],
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_STRINGIFY_FETCHES => false,
            ],
        );
        // NOW() and CURRENT_TIMESTAMP follow the center's clock, whatever zone the MySQL server uses.
        $pdo->exec("SET time_zone = '" . (new \DateTimeImmutable('now', new \DateTimeZone(Config::get('center_tz'))))->format('P') . "'");
        return self::$pdo = $pdo;
    }

    /** Run a statement; returns the PDOStatement. */
    public static function run(string $sql, array $params = []): \PDOStatement
    {
        [$sql, $params] = self::expand($sql, $params);
        $stmt = self::pdo()->prepare($sql);
        foreach ($params as $i => $v) {
            $type = match (true) {
                is_int($v) => PDO::PARAM_INT,
                is_bool($v) => PDO::PARAM_INT,
                $v === null => PDO::PARAM_NULL,
                default => PDO::PARAM_STR,
            };
            if (is_bool($v)) $v = $v ? 1 : 0;
            if (is_float($v)) $v = (string) $v;
            $stmt->bindValue($i + 1, $v, $type);
        }
        $stmt->execute();
        return $stmt;
    }

    /** All rows. */
    public static function query(string $sql, array $params = []): array
    {
        return self::run($sql, $params)->fetchAll();
    }

    /** First row or null. */
    public static function one(string $sql, array $params = []): ?array
    {
        $row = self::run($sql, $params)->fetch();
        return $row === false ? null : $row;
    }

    /** First column of the first row. */
    public static function value(string $sql, array $params = []): mixed
    {
        $v = self::run($sql, $params)->fetchColumn();
        return $v === false ? null : $v;
    }

    /** INSERT/UPDATE/DELETE: returns [insertId, affectedRows]. */
    public static function exec(string $sql, array $params = []): array
    {
        $stmt = self::run($sql, $params);
        return [(int) self::pdo()->lastInsertId(), $stmt->rowCount()];
    }

    public static function insert(string $sql, array $params = []): int
    {
        return self::exec($sql, $params)[0];
    }

    /** Run several queries in one transaction: Db::transaction(fn () => ...). Nested calls join the outer one. */
    public static function transaction(callable $work): mixed
    {
        $pdo = self::pdo();
        if ($pdo->inTransaction()) return $work();
        $pdo->beginTransaction();
        try {
            $result = $work();
            $pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    private static function expand(string $sql, array $params): array
    {
        $params = array_values($params);
        if (!array_filter($params, 'is_array')) return [$sql, $params];
        $out = [];
        $i = 0;
        // Skip ? inside quoted strings, such as '/photo?v='.
        $sql = preg_replace_callback('/\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*"|\?/', function ($m) use (&$i, $params, &$out) {
            if ($m[0] !== '?') return $m[0];
            $v = $params[$i++] ?? null;
            if (is_array($v)) {
                if (!$v) { $out[] = null; return 'NULL'; }
                array_push($out, ...array_values($v));
                return implode(', ', array_fill(0, count($v), '?'));
            }
            $out[] = $v;
            return '?';
        }, $sql);
        return [$sql, $out];
    }

    /** Decode JSON columns, which PDO returns as text (mysql2 returned them parsed). */
    public static function json(?string $value, bool $assoc = true): mixed
    {
        return $value === null ? null : json_decode($value, $assoc);
    }
}
