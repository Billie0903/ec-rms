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
            $r->body = $_POST;
        }
        return $r;
    }
}
