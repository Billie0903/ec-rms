<?php
declare(strict_types=1);

namespace App\Validators;

use App\V;

/** Notifications, family calls, photo captions and weekly summaries (same rules as the Node validators). */
final class FamilyRules
{
    public const NOTIFICATION_KINDS = ['update', 'urgent'];
    public const CALL_REASONS = ['hospital', 'fall', 'health_change', 'death', 'routine', 'medicine', 'other'];
    public const CALL_OUTCOMES = ['reached', 'no_answer', 'busy', 'wrong_number', 'left_message'];

    /** A message staff send to a resident's family. */
    public static function sendNotification(): \App\Schema
    {
        return V::obj([
            'kind' => V::enum(self::NOTIFICATION_KINDS, 'Choose a normal or an urgent notification.')->default('update'),
            'title' => V::str()->typeError('Enter a title.')->trim()->min(5, 'The title needs at least 5 characters.')->max(150, 'The title can be at most 150 characters.'),
            'body' => V::optionalText(1000),
            'audience' => V::enum(['all', 'full'], 'Choose who receives it.')->default('all'),
        ]);
    }

    /** Any number staff actually dialled: mobile, landline or overseas. Spaces and dots are removed. */
    private static function dialledPhone(): \App\Schema
    {
        return V::str()->typeError('Enter the phone number.')->transform(function ($v, $fail) {
            $clean = preg_replace('/[\s.()-]/u', '', $v);
            if (!preg_match('/^\+?\d{6,15}$/', $clean)) $fail('Enter a valid phone number.', false); // like zod's .pipe(regex): the object refinement still runs
            return $clean;
        })->optional()->preprocess(fn ($v) => $v === '' ? V::$UNDEF : $v);
    }

    public static function logCall(): \App\Schema
    {
        return V::obj([
            'relativeUserId' => V::cnum()->int()->positive()->nullable()->optional(),
            'contactName' => V::optionalText(100),
            'phone' => self::dialledPhone(),
            'reason' => V::enum(self::CALL_REASONS, 'Choose why you called.'),
            'outcome' => V::enum(self::CALL_OUTCOMES, 'Choose how the call went.'),
            'note' => V::optionalText(500),
        ])->refine(fn ($d) => !empty($d['relativeUserId']) || (!empty($d['contactName']) && !empty($d['phone'])),
            'Choose a relative, or enter the name and number you called.', ['contactName']);
    }

    public static function inboxQuery(): \App\Schema
    {
        return V::obj([
            'page' => V::cnum()->int()->min(1)->default(1),
            'pageSize' => V::cnum()->int()->min(1)->max(50)->default(20),
            'unread' => V::bool()->default(false)->preprocess(fn ($v) => $v === V::$UNDEF ? $v : ($v === 'true' || $v === '1' || $v === true)),
        ]);
    }

    public static function caption(): \App\Schema
    {
        return V::obj(['caption' => V::optionalText(500)]);
    }

    private static function summaryContent(): \App\VStr
    {
        return V::str()->trim()->min(10, 'Summary must be at least 10 characters.')->max(5000, 'Summary must be at most 5000 characters.');
    }

    public static function summaryId(): \App\Schema
    {
        return V::idParam('Invalid ID.');
    }

    public static function createSummary(): \App\Schema
    {
        return V::obj([
            'weekStart' => V::str()->refine(function ($v) {
                if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m)) return false;
                return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
            }, 'Week start must be a valid YYYY-MM-DD date.'),
            'content' => self::summaryContent(),
            'publish' => V::bool()->optional()->default(false),
        ]);
    }

    public static function updateSummary(): \App\Schema
    {
        return V::obj([
            'content' => self::summaryContent()->optional(),
            'publish' => V::bool()->optional(),
        ])->refine(fn ($d) => array_key_exists('content', $d) || array_key_exists('publish', $d), 'Provide content or publish status to update.');
    }
}
