<?php
declare(strict_types=1);

namespace App\Validators;

use App\Util;
use App\V;

/** Same rules as care.validator.js and health.validator.js (and client/src/validation/care.js). */
final class CareRules
{
    private const TIME = '/^([01]\d|2[0-3]):[0-5]\d$/';

    /** "2026-12-18T09:30" or "2026-12-18 09:30:15" => "2026-12-18 09:30:00". */
    public static function dateTime(): \App\Schema
    {
        return V::str()->regex('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/', 'Use the format YYYY-MM-DDTHH:MM.')
            ->transform(fn ($s) => substr(str_replace('T', ' ', $s), 0, 16) . ':00');
    }

    /** A date, null, or '' (meaning null). */
    private static function optionalDate(): \App\Schema
    {
        return V::isoDate()->nullable()->optional()->or(V::literal('')->transform(fn () => null));
    }

    private static function optionalNumber(int|float $min, int|float $max, string $label): \App\Schema
    {
        return V::num()->typeError("{$label} must be a number.")
            ->min($min, "{$label} must be between {$min} and {$max}.")->max($max, "{$label} must be between {$min} and {$max}.")->nullable()->optional()
            ->preprocess(fn ($v) => $v === V::$UNDEF ? $v : ($v === '' || $v === null ? null : \App\VNum::jsNumber($v)));
    }

    public static function medication(): \App\Schema
    {
        return V::obj([
            'name' => V::str()->trim()->min(2, 'Name must be at least 2 characters.')->max(150),
            'dosage' => V::str()->trim()->min(1, 'Dosage is required.')->max(50),
            'route' => V::enum(['oral', 'injection', 'topical', 'inhaled', 'other'])->default('oral'),
            'timesOfDay' => V::arr(V::str()->regex(self::TIME, 'Times must be HH:MM.'))->min(1, 'Add at least one time.')->max(8)
                ->transform(function ($t) { $t = array_values(array_unique($t)); sort($t, SORT_STRING); return $t; }),
            'instructions' => V::optionalText(255),
            'startDate' => V::isoDate(),
            'endDate' => self::optionalDate(),
            'prescribedBy' => V::optionalText(100),
            // Stock (PHP app): the item it is given from and how many units one dose uses.
            'itemId' => V::num()->int()->min(1)->nullable()->optional(),
            'doseQty' => self::optionalNumber(0.01, 1000, 'Dose amount'),
        ])->refine(fn ($m) => empty($m['endDate']) || $m['endDate'] >= $m['startDate'], 'End date cannot be before start date.', ['endDate'])
          ->refine(fn ($m) => empty($m['itemId']) || ($m['doseQty'] ?? null) !== null, 'Enter how much one dose uses.', ['doseQty']);
    }

    public static function medicationQuery(): \App\Schema
    {
        return V::obj(['includeStopped' => V::enum(['true', 'false'])->default('false')]);
    }

    public static function vitals(): \App\Schema
    {
        return V::obj([
            'measuredAt' => self::dateTime()->optional(),
            'bpSystolic' => self::optionalNumber(50, 250, 'Systolic pressure'),
            'bpDiastolic' => self::optionalNumber(30, 150, 'Diastolic pressure'),
            'pulse' => self::optionalNumber(30, 200, 'Pulse'),
            'temperatureC' => self::optionalNumber(34, 42, 'Temperature'),
            'spo2' => self::optionalNumber(50, 100, 'SpO2'),
            'weightKg' => self::optionalNumber(20, 200, 'Weight'),
            'bloodSugarMmol' => self::optionalNumber(1, 35, 'Blood sugar'),
        ])
            ->refine(fn ($v) => (($v['bpSystolic'] ?? null) === null) === (($v['bpDiastolic'] ?? null) === null), 'Enter both blood pressure values.', ['bpDiastolic'])
            ->refine(fn ($v) => (bool) array_filter(['bpSystolic', 'pulse', 'temperatureC', 'spo2', 'weightKg', 'bloodSugarMmol'], fn ($k) => ($v[$k] ?? null) !== null),
                'Enter at least one measurement.', ['bpSystolic']);
    }

    public static function vitalsQuery(): \App\Schema
    {
        return V::obj(['days' => V::cnum()->int()->min(1)->max(365)->optional()->default(30)]);
    }

    public const NOTE_CATEGORIES = ['daily', 'health', 'incident', 'activity'];

    public static function careNote(): \App\Schema
    {
        return V::obj([
            'category' => V::enum(self::NOTE_CATEGORIES)->default('daily'),
            'note' => V::str()->trim()->min(5, 'Note must be at least 5 characters.')->max(2000, 'Note must be at most 2000 characters.'),
            'visibleToFamily' => V::bool()->default(false),
        ]);
    }

    public static function careNoteQuery(): \App\Schema
    {
        return V::obj(['category' => V::enum(self::NOTE_CATEGORIES)->optional()]);
    }

    public static function schedule(): \App\Schema
    {
        return V::obj([
            'title' => V::str()->trim()->min(2, 'Title must be at least 2 characters.')->max(150),
            'type' => V::enum(['activity', 'appointment', 'therapy', 'visit'])->default('activity'),
            'startAt' => self::dateTime(),
            'endAt' => self::dateTime()->nullable()->optional()->or(V::literal('')->transform(fn () => null)),
            'location' => V::optionalText(150),
            'notes' => V::optionalText(255),
        ])->refine(fn ($s) => empty($s['endAt']) || $s['endAt'] >= $s['startAt'], 'End time cannot be before start time.', ['endAt']);
    }

    public static function scheduleQuery(): \App\Schema
    {
        return V::obj(['when' => V::enum(['upcoming', 'past'])->default('upcoming')]);
    }

    public static function allergy(): \App\Schema
    {
        return V::obj([
            'allergen' => V::str()->trim()->min(2, 'Allergen must be at least 2 characters.')->max(100),
            'type' => V::enum(['drug', 'food', 'other'], 'Choose a type.'),
            'reaction' => V::optionalText(255),
            'severity' => V::enum(['mild', 'moderate', 'severe'])->default('moderate'),
        ]);
    }

    public static function condition(): \App\Schema
    {
        return V::obj([
            'name' => V::str()->trim()->min(2, 'Condition must be at least 2 characters.')->max(150),
            'sinceDate' => V::isoDate()->refine(fn ($d) => $d <= Util::utcToday(), 'Date cannot be in the future.')->nullable()->optional()
                ->or(V::literal('')->transform(fn () => null)),
            'notes' => V::optionalText(255),
        ]);
    }
}
