<?php
declare(strict_types=1);

namespace App;

/**
 * Settings from src/config.php. For local runs and tests, environment variables
 * with the Node app's names (DB_HOST, JWT_SECRET, ...) override the file.
 */
final class Config
{
    private static array $c = [];

    public static function load(): void
    {
        $file = getenv('EC_RMS_CONFIG') ?: APP_DIR . '/config.php';
        $c = is_file($file) ? require $file : [];
        $env = static fn (string $k) => ($v = getenv($k)) === false ? null : $v;

        $c['env'] = $env('NODE_ENV') ?? $env('APP_ENV') ?? ($c['env'] ?? 'production');
        $c['client_url'] = rtrim($env('CLIENT_URL') ?? ($c['client_url'] ?? 'http://localhost:5173'), '/');
        $db = $c['db'] ?? [];
        $c['db'] = [
            'host' => $env('DB_HOST') ?? ($db['host'] ?? 'localhost'),
            'port' => (int) ($env('DB_PORT') ?? ($db['port'] ?? 3306)),
            'user' => $env('DB_USER') ?? ($db['user'] ?? ''),
            'password' => $env('DB_PASSWORD') ?? ($db['password'] ?? ''),
            'name' => $env('DB_NAME') ?? ($db['name'] ?? 'ec_rms'),
        ];
        $c['jwt_secret'] = $env('JWT_SECRET') ?? ($c['jwt_secret'] ?? '');
        $c['jwt_expires_hours'] = (int) ($c['jwt_expires_hours'] ?? 8);
        $c['invite_ttl_hours'] = (int) ($env('INVITE_TTL_HOURS') ?? ($c['invite_ttl_hours'] ?? 72));
        $c['reset_ttl_minutes'] = (int) ($env('RESET_TTL_MINUTES') ?? ($c['reset_ttl_minutes'] ?? 60));
        $c['center_phone'] = $env('CENTER_PHONE') ?? ($c['center_phone'] ?? '');
        $c['center_tz'] = $env('CENTER_TZ') ?? ($c['center_tz'] ?? 'Asia/Ho_Chi_Minh');
        $c['upload_dir'] = $env('UPLOAD_DIR') ?? ($c['upload_dir'] ?? APP_DIR . '/../uploads');
        $c['var_dir'] = $env('VAR_DIR') ?? ($c['var_dir'] ?? APP_DIR . '/../var');
        $c['setup_token'] = $env('SETUP_TOKEN') ?? ($c['setup_token'] ?? '');
        $smtp = $c['smtp'] ?? [];
        $c['smtp'] = [
            'host' => $env('SMTP_HOST') ?? ($smtp['host'] ?? ''),
            'port' => (int) ($env('SMTP_PORT') ?? ($smtp['port'] ?? 587)),
            'user' => $env('SMTP_USER') ?? ($smtp['user'] ?? ''),
            'password' => $env('SMTP_PASSWORD') ?? ($smtp['password'] ?? ''),
            'from' => $env('SMTP_FROM') ?? ($smtp['from'] ?? 'EC-RMS <no-reply@example.com>'),
        ];
        self::$c = $c;
        date_default_timezone_set($c['center_tz']);
    }

    public static function get(string $key): mixed
    {
        return self::$c[$key] ?? null;
    }

    public static function isProduction(): bool
    {
        return self::$c['env'] === 'production';
    }
}
