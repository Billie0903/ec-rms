<?php
declare(strict_types=1);

namespace App;

/** Consistent responses: { success: true, data, meta? }, same as the Node API. */
final class Res
{
    public function __construct(public int $status, public mixed $body = null, public ?string $file = null, public array $headers = [], public ?string $bytes = null) {}

    public static function ok(mixed $data, ?array $meta = null): self
    {
        return new self(200, $meta === null ? ['success' => true, 'data' => $data] : ['success' => true, 'data' => $data, 'meta' => $meta]);
    }

    public static function created(mixed $data): self { return new self(201, ['success' => true, 'data' => $data]); }
    public static function noContent(): self { return new self(204); }

    public static function error(ApiError $e): self
    {
        $err = ['code' => $e->errorCode, 'message' => $e->getMessage()];
        if ($e->details !== null) $err['details'] = $e->details;
        return new self($e->status, ['success' => false, 'error' => $err]);
    }

    /** A generated file to save (spreadsheets): never cached, always downloaded. */
    public static function download(string $bytes, string $name, string $type): self
    {
        return new self(200, null, null, ['Content-Type' => $type, 'Cache-Control' => 'no-store',
            'Content-Disposition' => 'attachment; filename="' . $name . '"'], $bytes);
    }

    /** Stream a private image. */
    public static function file(string $path, string $type, array $headers = []): self
    {
        return new self(200, null, $path, ['Content-Type' => $type, ...$headers]);
    }

    public function send(): void
    {
        http_response_code($this->status);
        header('X-Content-Type-Options: nosniff');
        foreach ($this->headers as $k => $v) header("$k: $v");
        if ($this->bytes !== null) {
            header('Content-Length: ' . strlen($this->bytes));
            echo $this->bytes;
            return;
        }
        if ($this->file !== null) {
            header('Content-Length: ' . filesize($this->file));
            readfile($this->file);
            return;
        }
        if ($this->status === 204) return;
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode($this->body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    }
}
