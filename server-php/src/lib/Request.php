<?php
declare(strict_types=1);

namespace App;

final class Request
{
    public string $method;
    public string $path;
    public array $params = [];
    public array $query;
    /** Parsed JSON body (or form fields for uploads). V::$UNDEF-free plain arrays. */
    public mixed $body;
    public array $cookies;
    public array $files;
    public string $ip;
    /** The signed-in user (set by Auth::authenticate). */
    public ?array $user = null;
    /** Validated values: ['params' => ..., 'query' => ..., 'body' => ...]. */
    public array $valid = [];

    public static function fromGlobals(): self
    {
        $r = new self();
        $r->method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        // Everything after /api, wherever the app is installed.
        $pos = strpos($uri, '/api');
        $r->path = rtrim($pos === false ? $uri : substr($uri, $pos + 4), '/') ?: '/';
        $r->query = $_GET;
        $r->cookies = $_COOKIE;
        $r->files = $_FILES;
        $r->ip = $_SERVER['REMOTE_ADDR'] ?? '';
        $r->body = [];
        $type = strtolower($_SERVER['CONTENT_TYPE'] ?? '');
        if (str_contains($type, 'application/json')) {
            $raw = file_get_contents('php://input');
            if (strlen($raw) > 100 * 1024) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.');
            if (trim($raw) !== '') {
                $decoded = json_decode($raw, true);
                if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
                    throw ApiError::badRequest('Request body is not valid JSON.');
                }
                // JSON {} decodes to [] in PHP; keep it an (empty) object.
                $r->body = $decoded;
            }
        } elseif (str_contains($type, 'multipart/form-data')) {
            if ($r->method === 'POST') {
                $r->body = $_POST;
                // Over post_max_size PHP drops the whole body: report it as a photo that is too large.
                if (!$_FILES && !$_POST && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) $r->files = ['photo' => ['error' => UPLOAD_ERR_INI_SIZE]];
            } else {
                // PHP only parses multipart bodies for POST; uploads also come as PUT.
                [$r->body, $r->files] = self::parseMultipart(file_get_contents('php://input'), $_SERVER['CONTENT_TYPE']); // the boundary is case-sensitive
            }
        }
        return $r;
    }

    /** A small multipart/form-data parser (fields and files), for PUT requests. */
    private static function parseMultipart(string $raw, string $type): array
    {
        $fields = [];
        $files = [];
        if (!preg_match('/boundary="?([^";]+)"?/i', $type, $m)) return [$fields, $files];
        $parts = explode('--' . $m[1], $raw);
        foreach ($parts as $part) {
            if ($part === '' || str_starts_with($part, '--')) continue;
            $part = preg_replace('/^\r\n/', '', $part);
            $split = strpos($part, "\r\n\r\n");
            if ($split === false) continue;
            $head = substr($part, 0, $split);
            $content = substr($part, $split + 4);
            if (str_ends_with($content, "\r\n")) $content = substr($content, 0, -2);
            if (!preg_match('/name="([^"]*)"/i', $head, $nm)) continue;
            if (preg_match('/filename="([^"]*)"/i', $head, $fn)) {
                $tmp = tempnam(sys_get_temp_dir(), 'up');
                file_put_contents($tmp, $content);
                register_shutdown_function(fn () => @unlink($tmp));
                $ctype = preg_match('/content-type:\s*([^\r\n]+)/i', $head, $ct) ? trim($ct[1]) : 'application/octet-stream';
                $files[$nm[1]] = ['name' => $fn[1], 'type' => $ctype, 'tmp_name' => $tmp, 'error' => UPLOAD_ERR_OK, 'size' => strlen($content)];
            } else {
                $fields[$nm[1]] = $content;
            }
        }
        return [$fields, $files];
    }
}
