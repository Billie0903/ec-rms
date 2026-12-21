<?php
declare(strict_types=1);

namespace App\Validators;

use App\V;

/** Medicine and supplies stock. Numbers may come as text from forms. */
final class StockRules
{
    private static function date(): \App\Schema
    {
        return V::isoDate()->nullable()->optional()->or(V::literal('')->transform(fn () => null));
    }

    private static function text(int $max): \App\Schema
    {
        return V::optionalText($max);
    }

    private static function qty(string $label = 'Quantity'): \App\VNum
    {
        return V::cnum()->typeError("{$label} must be a number.")->positive("{$label} must be more than 0.")->max(1000000);
    }

    private static function optionalId(): \App\Schema
    {
        return V::cnum()->int()->positive()->nullable()->optional()->preprocess(fn ($v) => $v === '' ? null : $v);
    }

    public static function category(): \App\Schema
    {
        return V::obj([
            'name' => V::str()->trim()->min(2, 'Name must be at least 2 characters.')->max(100),
            'kind' => V::enum(['medicine', 'supply'], 'Choose medicine or supply.'),
        ]);
    }

    public static function item(): \App\Schema
    {
        return V::obj([
            'categoryId' => V::cnum()->int()->positive('Choose a category.'),
            'name' => V::str()->trim()->min(2, 'Name must be at least 2 characters.')->max(150),
            'strength' => self::text(50),
            'form' => self::text(50),
            'unit' => V::str()->trim()->min(1, 'Enter the unit (viên, ml, gói, cái…).')->max(20),
            'countPerDose' => V::bool()->optional()->default(true),
            'minQuantity' => V::cnum()->min(0)->max(1000000)->nullable()->optional()->preprocess(fn ($v) => $v === '' ? null : $v),
            'note' => self::text(255),
            'active' => V::bool()->optional()->default(true),
        ]);
    }

    public static function receive(): \App\Schema
    {
        return V::obj([
            'itemId' => V::cnum()->int()->positive('Choose an item.'),
            'residentId' => self::optionalId(),
            'source' => V::enum(['family', 'center', 'prescription', 'other'], 'Choose where it came from.'),
            'quantity' => self::qty(),
            'unitPrice' => V::cnum()->min(0)->max(100000000)->nullable()->optional()->preprocess(fn ($v) => $v === '' ? null : $v),
            'lotNumber' => self::text(50),
            'receivedAt' => self::date(),
            'expiryDate' => self::date(),
            'openedAt' => self::date(),
            'useWithinDays' => V::cnum()->int()->min(1)->max(3650)->nullable()->optional()->preprocess(fn ($v) => $v === '' ? null : $v),
            'broughtBy' => self::text(100),
            'note' => self::text(500),
        ])->refine(fn ($d) => $d['source'] !== 'family' || !empty($d['residentId']), 'Medicine brought by a family belongs to a resident.', ['residentId']);
    }

    public static function count(): \App\Schema
    {
        return V::obj(['quantityLeft' => V::cnum()->min(0)->max(1000000), 'note' => self::text(500)]);
    }

    public static function remove(): \App\Schema
    {
        return V::obj([
            'quantity' => self::qty()->optional(),
            'reason' => V::enum(['expired', 'damaged', 'lost', 'returned', 'other'])->optional(),
            'note' => self::text(500),
        ]);
    }

    public static function open(): \App\Schema
    {
        return V::obj(['openedAt' => self::date(), 'useWithinDays' => V::cnum()->int()->min(1)->max(3650)->nullable()->optional()->preprocess(fn ($v) => $v === '' ? null : $v), 'note' => self::text(500)]);
    }

    public static function issue(): \App\Schema
    {
        return V::obj(['itemId' => V::cnum()->int()->positive('Choose an item.'), 'residentId' => self::optionalId(), 'quantity' => self::qty(), 'note' => self::text(500)]);
    }

    public static function batchesQuery(): \App\Schema
    {
        return V::obj([
            'itemId' => V::cnum()->int()->positive(),
            'residentId' => V::cnum()->int()->positive()->optional(),
            'center' => V::enum(['true', 'false'])->optional()->default('false'),
            'includeFinished' => V::enum(['true', 'false'])->optional()->default('false'),
        ]);
    }

    public static function movementsQuery(): \App\Schema
    {
        $d = V::str()->regex('/^\d{4}-\d{2}-\d{2}$/', 'Use the format YYYY-MM-DD.')->optional();
        return V::obj([
            'itemId' => V::cnum()->int()->positive()->optional(),
            'residentId' => V::cnum()->int()->positive()->optional(),
            'kind' => V::enum(['receive', 'dose', 'dose_undo', 'issue', 'count', 'discard', 'return', 'open'])->optional(),
            'from' => $d, 'to' => $d,
            'fromCenter' => V::enum(['true', 'false'])->optional(),
            'page' => V::cnum()->int()->min(1)->optional()->default(1),
            'pageSize' => V::cnum()->int()->min(1)->max(200)->optional()->default(50),
        ]);
    }

    public static function rangeQuery(): \App\Schema
    {
        $d = V::str()->regex('/^\d{4}-\d{2}-\d{2}$/', 'Use the format YYYY-MM-DD.')->optional();
        return V::obj(['from' => $d, 'to' => $d]);
    }

    public static function call(): \App\Schema
    {
        return V::obj([
            'relativeUserId' => self::optionalId(),
            'contactName' => self::text(100),
            'phone' => self::text(20),
            'outcome' => V::enum(['reached', 'no_answer', 'busy', 'wrong_number', 'left_message'], 'Choose how the call went.'),
            'promisedDate' => self::date(),
            'note' => self::text(500),
        ])->refine(fn ($d) => !empty($d['relativeUserId']) || (!empty($d['contactName']) && !empty($d['phone'])), 'Choose who you called.', ['relativeUserId']);
    }

    public static function close(): \App\Schema
    {
        return V::obj(['status' => V::enum(['closed', 'cancelled']), 'note' => self::text(500)]);
    }

    public static function link(): \App\Schema
    {
        return V::obj([
            'itemId' => V::cnum()->int()->positive()->nullable(),
            'doseQty' => V::cnum()->positive('Dose amount must be more than 0.')->max(1000)->nullable()->optional(),
        ])->refine(fn ($d) => $d['itemId'] === null || ($d['doseQty'] ?? null) !== null, 'Enter how much one dose uses.', ['doseQty']);
    }

    public static function exportParams(): \App\Schema
    {
        return V::obj(['kind' => V::enum(['stock', 'movements', 'covered'], 'Unknown export.')]);
    }
}
