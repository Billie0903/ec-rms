<?php
declare(strict_types=1);

namespace App\Validators;

use App\Permissions;
use App\Util;
use App\V;

/** Same rules as server/src/validators/user.validator.js. */
final class UserRules
{
    private static function blankToNull(): \Closure
    {
        return fn ($v) => is_string($v) && trim($v) === '' ? null : $v;
    }

    /** Optional phone, stored as 0xxxxxxxxx. '' or null clears it. */
    public static function phone(): \App\Schema
    {
        return V::str()->transform(function ($v, $fail) {
            $p = Util::normalizePhone($v);
            if ($p === null) $fail('Enter a valid Vietnamese phone number.');
            return $p;
        })->nullable()->optional()->preprocess(self::blankToNull());
    }

    /** Optional email. '' or null clears it. */
    public static function email(): \App\Schema
    {
        return V::str()->trim()->toLowerCase()->email('Enter a valid email address.')->max(255)->nullable()->optional()->preprocess(self::blankToNull());
    }

    public static function fullName(): \App\VStr
    {
        return V::str()->trim()->min(2, 'Full name must be at least 2 characters.')->max(100);
    }

    public static function deleteRequest(): \App\Schema
    {
        return V::obj(['reason' => V::str()->trim()->min(10, 'Reason must be at least 10 characters.')->max(500, 'Reason must be at most 500 characters.')]);
    }

    private static function newUserFields(): array
    {
        return ['fullName' => self::fullName(), 'email' => self::email(), 'phone' => self::phone()];
    }

    /** Everyone signs in with an email or a phone number; relatives always with a phone number. */
    private static function withContactRule(\App\Schema $s): \App\Schema
    {
        return $s->superRefine(function ($d, $add) {
            if (($d['role'] ?? null) === 'relative' && empty($d['phone'])) { $add(['phone'], 'A relative needs a phone number to sign in.'); return; }
            if (empty($d['email']) && empty($d['phone'])) $add(['email'], 'Enter an email or a phone number.');
        });
    }

    public static function create(): \App\Schema
    {
        return self::withContactRule(V::obj([...self::newUserFields(), 'role' => V::enum(Permissions::ROLES, 'Choose a role.')]));
    }

    public static function update(): \App\Schema
    {
        return V::obj([
            'fullName' => self::fullName()->optional(),
            'email' => self::email(),
            'phone' => self::phone(),
            'role' => V::enum(Permissions::ROLES)->optional(),
            'status' => V::enum(['active', 'disabled', 'invited'])->optional(),
        ]);
    }

    public static function permissionSwitch(): \App\Schema
    {
        return V::obj([
            'role' => V::enum(Permissions::ROLES, 'Choose a role.'),
            'permission' => V::enum(array_keys(Permissions::TABLE), 'Unknown permission.'),
            'allowed' => V::bool(),
        ]);
    }

    public static function permissionReset(): \App\Schema
    {
        return V::obj(['role' => V::enum(Permissions::EDITABLE_ROLES)->optional()]);
    }

    public static function listQuery(): \App\Schema
    {
        return V::obj([
            'role' => V::enum(Permissions::ROLES)->optional(),
            'q' => V::str()->trim()->max(100)->optional()->default(''),
        ]);
    }

    private static function linkFields(): array
    {
        return [
            'relationship' => V::str()->trim()->min(2, 'Relationship must be at least 2 characters.')->max(50),
            'accessLevel' => V::enum(['full', 'basic'])->default('basic'),
            'photoConsent' => V::bool()->default(false),
            'isEmergencyContact' => V::bool()->default(false),
            'isLegalGuardian' => V::bool()->default(false),
            'consentNote' => V::optionalText(255),
        ];
    }

    /** Link an existing relative account, or create a new one in the same step. */
    public static function createLink(): \App\Schema
    {
        return V::obj([
            'relativeUserId' => V::cnum()->int()->positive()->optional(),
            'newRelative' => self::withContactRule(V::obj(self::newUserFields())->transform(fn ($d) => [...$d, 'role' => 'relative']))->optional(),
            'consentConfirmed' => V::literal(true, 'Confirm that consent has been recorded.'),
            ...self::linkFields(),
        ])->refine(fn ($d) => !empty($d['relativeUserId']) !== !empty($d['newRelative']), 'Choose an existing relative or enter a new one.', ['relativeUserId']);
    }

    public static function updateLink(): \App\Schema
    {
        return V::obj([
            'relationship' => self::linkFields()['relationship']->optional(),
            'accessLevel' => V::enum(['full', 'basic'])->optional(),
            'photoConsent' => V::bool()->optional(),
            'isEmergencyContact' => V::bool()->optional(),
            'isLegalGuardian' => V::bool()->optional(),
            'active' => V::bool()->optional(),
        ]);
    }

    public static function auditQuery(): \App\Schema
    {
        return V::obj([
            'action' => V::str()->trim()->max(50)->optional(),
            'entityType' => V::str()->trim()->max(50)->optional(),
            'actorId' => V::cnum()->int()->positive()->optional(),
            'from' => V::str()->regex('/^\d{4}-\d{2}-\d{2}$/')->optional(),
            'to' => V::str()->regex('/^\d{4}-\d{2}-\d{2}$/')->optional(),
            'page' => V::cnum()->int()->min(1)->optional()->default(1),
            'pageSize' => V::cnum()->int()->min(1)->max(100)->optional()->default(20),
        ]);
    }
}
