<?php
declare(strict_types=1);

namespace App;

/** An error with an HTTP status and a stable code the frontend relies on. Same codes as the Node API. */
final class ApiError extends \Exception
{
    public function __construct(public int $status, public string $errorCode, string $message, public ?array $details = null)
    {
        parent::__construct($message);
    }

    public static function badRequest(string $message, ?array $details = null): self { return new self(400, 'VALIDATION_ERROR', $message, $details); }
    public static function unauthorized(string $message = 'Please log in.'): self { return new self(401, 'UNAUTHORIZED', $message); }
    public static function forbidden(string $message = 'You do not have permission to do this.'): self { return new self(403, 'FORBIDDEN', $message); }
    public static function notFound(string $message = 'Not found.'): self { return new self(404, 'NOT_FOUND', $message); }
    public static function conflict(string $message): self { return new self(409, 'CONFLICT', $message); }
    public static function gone(string $message): self { return new self(410, 'GONE', $message); }
}
