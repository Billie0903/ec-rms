<?php
declare(strict_types=1);

namespace App\Validators;

use App\V;

/** Rooms, beds, settings, placement, nurse assignment and doses (same rules as the Node validators). */
final class RoomRules
{
    public const ROOM_TYPES = ['vip', 'standard', 'special_care'];

    private static function roomFields(): array
    {
        return [
            'code' => V::str()->trim()->toUpperCase()->min(1, 'Enter the room code.')->max(20, 'Room code must be at most 20 characters.')
                ->regex('/^[\p{L}\d]+$/u', 'Use letters and numbers only, like A201.'),
            'name' => V::optionalText(100),
            'roomType' => V::enum(self::ROOM_TYPES, 'Choose a room type.'),
            'floor' => V::cnum()->int()->min(0)->max(20)->nullable()->optional()->preprocess(fn ($v) => $v === '' ? null : $v),
            'zone' => V::str()->max(10)->nullable()->optional()->preprocess(fn ($v) => is_string($v) ? (mb_strtoupper(trim($v)) ?: null) : $v),
            'note' => V::optionalText(255),
            // 0 is allowed for a room whose purpose is not confirmed yet (no beds).
            'bedCount' => V::cnum()->int()->min(0, 'Beds must be between 0 and 8.')->max(8, 'A room has at most 8 beds.'),
        ];
    }

    public static function createRoom(): \App\Schema
    {
        return V::obj(self::roomFields());
    }

    public static function updateRoom(): \App\Schema
    {
        return V::obj([...self::roomFields(), 'status' => V::enum(['open', 'closed'])->optional()])->partial();
    }

    public static function updateBed(): \App\Schema
    {
        return V::obj([
            'status' => V::enum(['in_service', 'out_of_service'])->optional(),
            'note' => V::optionalText(255),
        ])->refine(fn ($d) => array_key_exists('status', $d) || array_key_exists('note', $d), 'Nothing to change.');
    }

    public static function settings(): \App\Schema
    {
        return V::obj([
            'maxRooms' => V::cnum()->int()->min(1, 'At least 1 room.')->max(200)->optional(),
            'licensedCapacity' => V::cnum()->int()->min(1, 'At least 1 resident.')->max(1000)->optional(),
            'nurseTarget' => V::cnum()->int()->min(1, 'At least 1 resident per nurse.')->max(30, 'At most 30 residents per nurse.')->optional(),
            'photoRetentionDays' => V::cnum()->int()->min(1, 'At least 1 day.')->max(90, 'At most 90 days.')->optional(),
            'restockDays' => V::cnum()->int()->min(1, 'At least 1 day.')->max(60, 'At most 60 days.')->optional(),
            'restockCallHours' => V::cnum()->int()->min(1, 'At least 1 hour.')->max(168, 'At most 168 hours (7 days).')->optional(),
            'expiryWarnDays' => V::cnum()->int()->min(1, 'At least 1 day.')->max(180, 'At most 180 days.')->optional(),
        ]);
    }

    public static function placement(): \App\Schema
    {
        return V::obj([
            'bedId' => V::cnum()->int()->positive('Choose a bed.'),
            'note' => V::optionalText(255),
            'acknowledgeGenderMix' => V::bool()->optional()->default(false),
        ]);
    }

    private static function assignFields(): array
    {
        return [
            'nurseId' => V::cnum()->int()->positive()->nullable(),
            'acknowledgeOverTarget' => V::bool()->optional()->default(false),
        ];
    }

    public static function assign(): \App\Schema
    {
        return V::obj(self::assignFields());
    }

    public static function bulkAssign(): \App\Schema
    {
        return V::obj([
            ...self::assignFields(),
            'residentIds' => V::arr(V::cnum()->int()->positive())->min(1, 'Choose at least one resident.')->max(100)
                ->transform(fn ($ids) => array_values(array_unique($ids))),
        ]);
    }

    public const DOSE_STATUSES = ['given', 'refused', 'missed'];

    public static function dose(): \App\Schema
    {
        return V::obj([
            'date' => V::isoDate(),
            'time' => V::str()->regex('/^([01]\d|2[0-3]):[0-5]\d$/', 'Time must be HH:MM.'),
            'status' => V::enum(self::DOSE_STATUSES, 'Choose given, refused or missed.'),
            'note' => V::optionalText(255),
        ])->refine(fn ($d) => $d['status'] === 'given' || (($d['note'] ?? null) !== null && \App\VStr::len($d['note']) >= 3),
            'Say why the dose was refused or missed (at least 3 characters).', ['note']);
    }

    public static function checklistQuery(): \App\Schema
    {
        return V::obj([
            // A YYYY-MM-DD date, or 'yesterday' (in center time). Default: today.
            'date' => V::union(V::literal('yesterday'), V::isoDate())->optional(),
            // 'me' = residents whose primary nurse is the signed-in user
            'nurseId' => V::union(V::literal('me'), V::cnum()->int()->positive())->optional(),
        ]);
    }
}
