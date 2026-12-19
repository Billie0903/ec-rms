<?php
declare(strict_types=1);

namespace App\Validators;

use App\Util;
use App\V;

/** Same rules as server/src/validators/resident.validator.js (and client/src/validation/resident.js). */
final class ResidentRules
{
    public const STATUSES = ['active', 'hospital', 'discharged', 'deceased', 'archived'];
    public const EDITABLE_STATUSES = ['active', 'hospital', 'discharged', 'deceased'];
    public const MOBILITY = ['independent', 'walking_aid', 'wheelchair', 'bedridden'];
    public const FALL_RISKS = ['low', 'medium', 'high'];
    public const GENDERS = ['male', 'female', 'other'];

    private static function ageOn(string $dob, string $on): int
    {
        [$y, $m, $d] = array_map('intval', explode('-', $dob));
        [$ty, $tm, $td] = array_map('intval', explode('-', $on));
        return $ty - $y - (($tm < $m || ($tm === $m && $td < $d)) ? 1 : 0);
    }

    public static function resident(): \App\Schema
    {
        return V::obj([
            'fullName' => V::str()->trim()->min(2, 'Full name must be at least 2 characters.')->max(100, 'Full name must be at most 100 characters.'),
            'dateOfBirth' => V::isoDate()->refine(function ($d) { $a = self::ageOn($d, Util::utcToday()); return $a >= 50 && $a <= 120; }, 'Age must be between 50 and 120.'),
            'gender' => V::enum(self::GENDERS, 'Choose a gender.'),
            'admissionDate' => V::isoDate()->refine(fn ($d) => $d <= Util::utcToday(), 'Admission date cannot be in the future.'),
            'status' => V::enum(self::EDITABLE_STATUSES, 'Choose a valid status.')->default('active'),
            'mobilityLevel' => V::enum(self::MOBILITY)->default('independent'),
            'fallRisk' => V::enum(self::FALL_RISKS)->default('low'),
            'dietNotes' => V::optionalText(255),
            'cognitiveStatus' => V::optionalText(255),
            'primaryDoctor' => V::optionalText(100),
            'preferredHospital' => V::optionalText(150),
        ])->refine(fn ($r) => $r['admissionDate'] >= $r['dateOfBirth'], 'Admission date must be after date of birth.', ['admissionDate']);
    }

    public static function listQuery(): \App\Schema
    {
        return V::obj([
            'q' => V::str()->trim()->max(100)->optional()->default(''),
            'status' => V::enum([...self::STATUSES, 'all'])->optional(),
            'fallRisk' => V::enum(self::FALL_RISKS)->optional(),
            'bed' => V::enum(['none'])->optional(),
            // 'me' is replaced by the signed-in user's id; 'none' = no primary nurse.
            'nurseId' => V::union(V::enum(['me', 'none']), V::cnum()->int()->positive())->optional(),
            'roomId' => V::cnum()->int()->positive()->optional(),
            'sort' => V::enum(['name', 'room', 'admissionDate', 'age'])->default('name'),
            'order' => V::enum(['asc', 'desc'])->default('asc'),
            'page' => V::cnum()->int()->min(1)->default(1),
            'pageSize' => V::cnum()->int()->min(1)->max(100)->default(10),
        ]);
    }

    public static function reason(): \App\Schema
    {
        return V::obj(['reason' => V::str()->trim()->min(10, 'Reason must be at least 10 characters.')->max(500, 'Reason must be at most 500 characters.')]);
    }

    public static function review(): \App\Schema
    {
        return V::obj([
            'decision' => V::enum(['approve', 'reject'], 'Decision must be approve or reject.'),
            'note' => V::optionalText(500),
        ])->refine(fn ($d) => $d['decision'] === 'approve' || (($d['note'] ?? null) !== null && \App\VStr::len($d['note']) >= 5),
            'Please give a reason (at least 5 characters) when rejecting.', ['note']);
    }

    public static function archiveQuery(): \App\Schema
    {
        return V::obj(['status' => V::enum(['pending', 'approved', 'rejected', 'cancelled', 'all'])->default('pending')]);
    }
}
