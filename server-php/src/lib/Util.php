<?php
declare(strict_types=1);

namespace App;

/** Small helpers shared by the services (contact parsing, tokens, center time, photo URLs). */
final class Util
{
    /** "0912 000 004", "0912.000.004" and "+84912000004" all become "0912000004". null if not a valid number. */
    public static function normalizePhone(mixed $value): ?string
    {
        if (!is_string($value)) return null;
        $compact = preg_replace('/[\s.()-]/', '', $value);
        if (!preg_match('/^(0|\+84)(3|5|7|8|9)\d{8}$/', $compact)) return null;
        return str_starts_with($compact, '+84') ? '0' . substr($compact, 3) : $compact;
    }

    /** What someone typed to sign in: ['email' => ..] or ['phone' => ..], or null if it is neither. */
    public static function parseIdentifier(mixed $value): ?array
    {
        $text = trim((string) ($value ?? ''));
        if (str_contains($text, '@')) return preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $text) ? ['email' => mb_strtolower($text)] : null;
        $phone = self::normalizePhone($text);
        return $phone ? ['phone' => $phone] : null;
    }

    /** A random URL-safe token for activation and reset links. Only its hash is stored. */
    public static function generateToken(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    /** Today's date at the center (YYYY-MM-DD). */
    public static function centerToday(): string
    {
        return (new \DateTimeImmutable('now', new \DateTimeZone(Config::get('center_tz'))))->format('Y-m-d');
    }

    /** UTC date, like new Date().toISOString().slice(0, 10) in the Node validators. */
    public static function utcToday(): string
    {
        return gmdate('Y-m-d');
    }

    public static function dayBefore(string $date): string
    {
        return (new \DateTimeImmutable($date . ' 12:00:00', new \DateTimeZone('UTC')))->modify('-1 day')->format('Y-m-d');
    }

    public static function residentPhotoUrlSql(string $alias = 'r'): string
    {
        return "IF({$alias}.photo_file IS NULL, NULL, CONCAT('/api/files/residents/', {$alias}.id, '/photo?v=', SUBSTRING({$alias}.photo_file, 9, 8)))";
    }

    public static function userPhotoUrlSql(string $alias = 'u'): string
    {
        return "IF({$alias}.photo_file IS NULL, NULL, CONCAT('/api/files/users/', {$alias}.id, '/photo?v=', SUBSTRING({$alias}.photo_file, 9, 8)))";
    }

    public static function photoUpdateUrl(int|string $id): string
    {
        return "/api/files/photo-updates/{$id}";
    }

    /** JavaScript's Number() for a DECIMAL column: '37.0' => 37, '36.5' => 36.5, null stays null. */
    public static function num(mixed $v): int|float|null
    {
        if ($v === null) return null;
        $f = (float) $v;
        return floor($f) == $f && abs($f) < 1e15 ? (int) $f : $f;
    }

    /** Pick keys from an array, leaving out missing ones. */
    public static function pick(array $a, array $keys): array
    {
        return array_intersect_key($a, array_flip($keys));
    }
}
