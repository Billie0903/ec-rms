<?php
declare(strict_types=1);

namespace App\Validators;

use App\Util;
use App\V;

/** Same rules as server/src/validators/auth.validator.js (and client/src/validation/auth.js). */
final class AuthRules
{
    public static function password(): \App\VStr
    {
        return V::str()->min(8, 'Password must be at least 8 characters.')->max(72, 'Password must be at most 72 characters.')
            ->regex('/[A-Za-z]/', 'Password must contain a letter.')->regex('/[0-9]/', 'Password must contain a number.');
    }

    /** An email or a Vietnamese phone number, parsed to ['email' => ..] or ['phone' => ..]. */
    public static function identifier(): \App\VStr
    {
        return V::str()->max(255)->transform(function ($v, $fail) {
            $id = Util::parseIdentifier($v);
            if (!$id) $fail('Enter your email or phone number.');
            return $id;
        });
    }

    public static function login(): \App\Schema
    {
        // `email` is still accepted from older clients.
        return V::obj(['identifier' => self::identifier(), 'password' => V::str()->min(1, 'Enter your password.')])
            ->preprocess(fn ($b) => is_array($b) && !array_key_exists('identifier', $b) && array_key_exists('email', $b) ? [...$b, 'identifier' => $b['email']] : $b);
    }

    public static function forgot(): \App\Schema
    {
        return V::obj(['identifier' => self::identifier()]);
    }

    public static function reset(): \App\Schema
    {
        return V::obj([
            'token' => V::str()->min(20, 'This link is not valid.'),
            'password' => self::password(),
            'confirmPassword' => V::str(),
        ])->refine(fn ($d) => $d['password'] === $d['confirmPassword'], 'Passwords do not match.', ['confirmPassword']);
    }

    public static function activate(): \App\Schema
    {
        return V::obj([
            'token' => V::str()->min(20, 'This activation link is not valid.'),
            'password' => self::password(),
            'confirmPassword' => V::str(),
            'acceptPrivacy' => V::literal(true, 'You must accept the privacy notice to continue.'),
        ])->refine(fn ($d) => $d['password'] === $d['confirmPassword'], 'Passwords do not match.', ['confirmPassword']);
    }

    public static function tokenParam(): \App\Schema
    {
        return V::obj(['token' => V::str()->min(20, 'This activation link is not valid.')]);
    }

    public static function changePassword(): \App\Schema
    {
        return V::obj([
            'currentPassword' => V::str()->min(1, 'Enter your current password.'),
            'newPassword' => self::password(),
            'confirmPassword' => V::str(),
        ])
            ->refine(fn ($d) => $d['newPassword'] === $d['confirmPassword'], 'Passwords do not match.', ['confirmPassword'])
            ->refine(fn ($d) => $d['newPassword'] !== $d['currentPassword'], 'New password must be different from your current password.', ['newPassword']);
    }
}
