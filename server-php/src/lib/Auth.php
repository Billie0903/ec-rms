<?php
declare(strict_types=1);

namespace App;

use App\Models\UserModel;

/** Sign-in sessions: a signed JWT in an httpOnly cookie, like the Node app (same cookie name and format). */
final class Auth
{
    public const COOKIE = 'ec_rms_token';

    public static function sign(array $user): string
    {
        $now = time();
        return self::encode(['sub' => (int) $user['id'], 'role' => $user['role'], 'iat' => $now, 'exp' => $now + Config::get('jwt_expires_hours') * 3600]);
    }

    public static function setCookie(string $token): void
    {
        setcookie(self::COOKIE, $token, [
            'expires' => time() + 8 * 3600, 'path' => '/', 'httponly' => true,
            'secure' => Config::isProduction(), 'samesite' => 'Lax',
        ]);
    }

    public static function clearCookie(): void
    {
        setcookie(self::COOKIE, '', [
            'expires' => 1, 'path' => '/', 'httponly' => true,
            'secure' => Config::isProduction(), 'samesite' => 'Lax',
        ]);
    }

    /** Step: reads the cookie, loads the user, rejects disabled accounts and sessions older than a password change. */
    public static function authenticate(Request $req): void
    {
        $token = $req->cookies[self::COOKIE] ?? null;
        if (!$token) throw ApiError::unauthorized();
        $payload = self::decode($token);
        if (!$payload) throw ApiError::unauthorized('Your session has expired. Please log in again.');

        $found = UserModel::findForSession((int) $payload['sub']);
        if (!$found || $found['status'] !== 'active') throw ApiError::unauthorized();
        $changed = $found['passwordChangedTs'];
        unset($found['passwordChangedTs']);
        // 2 seconds of slack in case the database and app clocks differ slightly.
        if ($changed && $payload['iat'] < (int) floor((float) $changed) - 2) {
            throw ApiError::unauthorized('Your password was changed. Please log in again.');
        }
        $req->user = $found;
    }

    /** Step factory: allow only roles holding a permission. */
    public static function can(string $permission): \Closure
    {
        Permissions::can('admin', $permission); // fails early on a typo
        return function (Request $req) use ($permission): void {
            if (!$req->user) throw ApiError::unauthorized();
            if (!Permissions::can($req->user['role'], $permission)) throw ApiError::forbidden();
        };
    }

    /** Step factory: allow roles holding any one of the permissions. */
    public static function canAny(string ...$permissions): \Closure
    {
        foreach ($permissions as $p) Permissions::can('admin', $p);
        return function (Request $req) use ($permissions): void {
            if (!$req->user) throw ApiError::unauthorized();
            foreach ($permissions as $p) if (Permissions::can($req->user['role'], $p)) return;
            throw ApiError::forbidden();
        };
    }

    /** The user as sent to the browser, with what their role may do (the client hides buttons with it). */
    public static function withPermissions(array $user): array
    {
        return [...$user, 'permissions' => Permissions::forRole($user['role'])];
    }

    private static function b64(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
    private static function unb64(string $s): string|false { return base64_decode(strtr($s, '-_', '+/'), true); }

    public static function encode(array $payload): string
    {
        $h = self::b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $p = self::b64(json_encode($payload));
        return "$h.$p." . self::b64(hash_hmac('sha256', "$h.$p", Config::get('jwt_secret'), true));
    }

    public static function decode(string $token): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) return null;
        [$h, $p, $s] = $parts;
        $header = json_decode((string) self::unb64($h), true);
        if (($header['alg'] ?? null) !== 'HS256') return null;
        $expected = self::b64(hash_hmac('sha256', "$h.$p", Config::get('jwt_secret'), true));
        if (!hash_equals($expected, $s)) return null;
        $payload = json_decode((string) self::unb64($p), true);
        if (!is_array($payload) || !isset($payload['sub'], $payload['iat'])) return null;
        if (isset($payload['exp']) && $payload['exp'] <= time()) return null;
        return $payload;
    }
}
