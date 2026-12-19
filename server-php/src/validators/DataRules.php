<?php
declare(strict_types=1);

namespace App\Validators;

use App\V;
use App\Services\CareLog;
use App\Services\Exports;

/** Care log, spreadsheet export and import. */
final class DataRules
{
    private static function date(): \App\Schema
    {
        return V::str()->regex('/^\d{4}-\d{2}-\d{2}$/', 'Use the format YYYY-MM-DD.')->optional();
    }

    public static function careLogQuery(): \App\Schema
    {
        return V::obj([
            'userId' => V::cnum()->int()->positive()->optional(),
            'from' => self::date(),
            'to' => self::date(),
            'type' => V::enum(['all', ...CareLog::TYPES])->optional()->default('all'),
        ]);
    }

    public static function exportParams(): \App\Schema
    {
        return V::obj(['kind' => V::enum(Exports::KINDS, 'Unknown export.')]);
    }

    public static function exportQuery(): \App\Schema
    {
        return V::obj(['from' => self::date(), 'to' => self::date()]);
    }

    public static function importCommit(): \App\Schema
    {
        return V::obj(['token' => V::str()->regex('/^[a-f0-9]{32}$/', 'Upload the file again.')]);
    }
}
