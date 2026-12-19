<?php
declare(strict_types=1);

namespace App;

/**
 * Fixed-window limits per IP address, kept in small files under var/ratelimit.
 * The same name shares one counter, like one express-rate-limit instance used on several routes.
 */
final class RateLimit
{
    public static function step(string $name, int $limit, int $windowSeconds, string $message): \Closure
    {
        return function (Request $req) use ($name, $limit, $windowSeconds, $message): void {
            $dir = Config::get('var_dir') . '/ratelimit';
            if (!is_dir($dir)) @mkdir($dir, 0700, true);
            $file = $dir . '/' . $name . '-' . sha1($req->ip) . '.json';
            $fh = @fopen($file, 'c+');
            if (!$fh) return; // never lock people out because of a disk problem
            flock($fh, LOCK_EX);
            $data = json_decode(stream_get_contents($fh) ?: '', true) ?: ['start' => 0, 'count' => 0];
            $now = time();
            if ($now - $data['start'] >= $windowSeconds) $data = ['start' => $now, 'count' => 0];
            $data['count']++;
            ftruncate($fh, 0);
            rewind($fh);
            fwrite($fh, json_encode($data));
            flock($fh, LOCK_UN);
            fclose($fh);
            if ($data['count'] > $limit) {
                header('Retry-After: ' . max(1, $windowSeconds - ($now - $data['start'])));
                throw new ApiError(429, 'TOO_MANY_REQUESTS', $message);
            }
        };
    }
}
