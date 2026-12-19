<?php
declare(strict_types=1);

namespace App\Validators;

use App\V;
use App\Services\CareLog;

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
}
