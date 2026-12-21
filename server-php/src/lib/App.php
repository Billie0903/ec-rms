<?php
declare(strict_types=1);

namespace App;

final class App
{
    public static function run(): void
    {
        try {
            $req = Request::fromGlobals();
            $res = Routes::build()->dispatch($req);
            // Housekeeping after a normal answer: remove photo updates past their retention time.
            if (Config::get('db')['user'] !== '' && Config::get('jwt_secret') !== '') { self::afterResponse([Services\Photos::class, 'purgeExpiredIfDue']); self::afterResponse([Services\Stock::class, 'sweepIfDue']); }
        } catch (\Throwable $e) {
            $res = Res::error(self::toApiError($e));
        }
        $res->send();
        if (self::$after) {
            // Let the browser have its answer first, then do the slow work (sending email).
            if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
            elseif (function_exists('litespeed_finish_request')) litespeed_finish_request();
            foreach (self::$after as $fn) { try { $fn(); } catch (\Throwable $e) { error_log('[EC-RMS] ' . $e); } }
        }
    }

    /** @var callable[] */
    private static array $after = [];

    /** Run after the response has been sent. */
    public static function afterResponse(callable $fn): void
    {
        self::$after[] = $fn;
    }

    /** Central error handling: every error leaves the API in the same shape. */
    public static function toApiError(\Throwable $e): ApiError
    {
        if ($e instanceof ApiError) return $e;
        if ($e instanceof \PDOException && ($e->errorInfo[1] ?? null) === 1062) {
            $msg = $e->getMessage();
            $field = str_contains($msg, 'uq_users_email') ? 'email' : (str_contains($msg, 'uq_users_phone') ? 'phone' : null);
            if ($field) {
                return new ApiError(409, $field === 'email' ? 'EMAIL_TAKEN' : 'PHONE_TAKEN',
                    'This ' . ($field === 'email' ? 'email' : 'phone number') . ' is already used by another account.',
                    [['field' => $field, 'message' => 'Already used by another account.']]);
            }
            return ApiError::conflict('This record already exists.');
        }
        error_log('[EC-RMS] ' . $e);
        return new ApiError(500, 'INTERNAL_ERROR', Config::isProduction() ? 'Something went wrong. Please try again.' : $e->getMessage());
    }
}
