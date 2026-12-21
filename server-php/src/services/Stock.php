<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Labels;
use App\Models\RoomModel;
use App\Util;

/**
 * Medicine and supplies stock ("Kho thuốc & vật tư").
 *
 * A batch (lô) is one delivery of one item: it belongs to a resident (brought by the family or
 * bought for them) or to the center (resident_id NULL). Every change is a row in stock_movements
 * with who and when, so the stock can always be explained. Doses ticked "given" take from the
 * resident's own batches first (soonest expiry first), then from center stock; center stock used
 * for a resident is marked from_center so the center can ask the family to replace or pay for it.
 */
final class Stock
{
    // ---------- Settings ----------

    public static function settings(): array
    {
        $s = RoomModel::getSettings();
        return ['restockDays' => $s['restockDays'], 'restockCallHours' => $s['restockCallHours'], 'expiryWarnDays' => $s['expiryWarnDays']];
    }

    // ---------- Catalogue ----------

    public static function categories(): array
    {
        return Db::query('SELECT c.id, c.name, c.kind, (SELECT COUNT(*) FROM stock_items i WHERE i.category_id = c.id AND i.active = 1) AS items
                            FROM stock_categories c ORDER BY c.kind, c.name');
    }

    public static function createCategory(array $d, array $actor, string $ip): array
    {
        if (Db::value('SELECT id FROM stock_categories WHERE name = ?', [$d['name']])) throw ApiError::conflict('A category with this name already exists.');
        $id = Db::insert('INSERT INTO stock_categories (name, kind, created_by) VALUES (?, ?, ?)', [$d['name'], $d['kind'], (int) $actor['id']]);
        Audit::record((int) $actor['id'], 'stock.category_create', 'stock_category', $id, after: ['name' => $d['name'], 'kind' => $d['kind']], ip: $ip);
        return self::category($id);
    }

    public static function updateCategory(int $id, array $d, array $actor, string $ip): array
    {
        $before = self::category($id) ?? throw ApiError::notFound('Category not found.');
        if (Db::value('SELECT id FROM stock_categories WHERE name = ? AND id <> ?', [$d['name'], $id])) throw ApiError::conflict('A category with this name already exists.');
        Db::exec('UPDATE stock_categories SET name = ?, kind = ? WHERE id = ?', [$d['name'], $d['kind'], $id]);
        Audit::record((int) $actor['id'], 'stock.category_update', 'stock_category', $id, ['name' => $before['name'], 'kind' => $before['kind']], ['name' => $d['name'], 'kind' => $d['kind']], $ip);
        return self::category($id);
    }

    private static function category(int $id): ?array
    {
        return Db::one('SELECT id, name, kind FROM stock_categories WHERE id = ?', [$id]);
    }

    private const ITEM = 'SELECT i.id, i.category_id AS categoryId, c.name AS categoryName, c.kind, i.name, i.strength, i.form, i.unit,
                                 i.count_per_dose AS countPerDose, i.min_quantity AS minQuantity, i.note, i.active
                            FROM stock_items i JOIN stock_categories c ON c.id = i.category_id';

    private static function item(?array $i): ?array
    {
        if (!$i) return null;
        $i['countPerDose'] = (bool) $i['countPerDose'];
        $i['active'] = (bool) $i['active'];
        $i['minQuantity'] = $i['minQuantity'] === null ? null : (float) $i['minQuantity'];
        $i['label'] = self::itemLabel($i);
        return $i;
    }

    public static function itemLabel(array $i): string
    {
        return trim($i['name'] . ($i['strength'] ? ' ' . $i['strength'] : '')) . ' (' . $i['unit'] . ')';
    }

    public static function items(bool $includeInactive = false): array
    {
        return array_map([self::class, 'item'], Db::query(self::ITEM . ($includeInactive ? '' : ' WHERE i.active = 1') . ' ORDER BY c.kind, c.name, i.name, i.strength'));
    }

    public static function findItem(int $id): ?array
    {
        return self::item(Db::one(self::ITEM . ' WHERE i.id = ?', [$id]));
    }

    public static function createItem(array $d, array $actor, string $ip): array
    {
        if (!self::category($d['categoryId'])) throw ApiError::badRequest('Choose a category.', [['field' => 'categoryId', 'message' => 'Choose a category.']]);
        self::assertUniqueItem($d, null);
        $id = Db::insert('INSERT INTO stock_items (category_id, name, strength, form, unit, count_per_dose, min_quantity, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$d['categoryId'], $d['name'], $d['strength'] ?? null, $d['form'] ?? null, $d['unit'], ($d['countPerDose'] ?? true) ? 1 : 0, $d['minQuantity'] ?? null, $d['note'] ?? null, (int) $actor['id']]);
        Audit::record((int) $actor['id'], 'stock.item_create', 'stock_item', $id, after: ['name' => $d['name'], 'unit' => $d['unit']], ip: $ip);
        return self::findItem($id);
    }

    public static function updateItem(int $id, array $d, array $actor, string $ip): array
    {
        $before = self::findItem($id) ?? throw ApiError::notFound('Item not found.');
        if (!self::category($d['categoryId'])) throw ApiError::badRequest('Choose a category.', [['field' => 'categoryId', 'message' => 'Choose a category.']]);
        self::assertUniqueItem($d, $id);
        Db::exec('UPDATE stock_items SET category_id = ?, name = ?, strength = ?, form = ?, unit = ?, count_per_dose = ?, min_quantity = ?, note = ?, active = ? WHERE id = ?',
            [$d['categoryId'], $d['name'], $d['strength'] ?? null, $d['form'] ?? null, $d['unit'], ($d['countPerDose'] ?? true) ? 1 : 0, $d['minQuantity'] ?? null, $d['note'] ?? null, ($d['active'] ?? true) ? 1 : 0, $id]);
        $after = self::findItem($id);
        $keys = ['categoryId', 'name', 'strength', 'form', 'unit', 'countPerDose', 'minQuantity', 'active'];
        Audit::record((int) $actor['id'], 'stock.item_update', 'stock_item', $id, Util::pick($before, $keys), Util::pick($after, $keys), $ip);
        Db::transaction(fn () => self::checkCenterMinimum($id));
        return $after;
    }

    private static function assertUniqueItem(array $d, ?int $id): void
    {
        $dupe = Db::value('SELECT id FROM stock_items WHERE name = ? AND (strength <=> ?) AND unit = ?' . ($id ? ' AND id <> ?' : ''),
            array_merge([$d['name'], $d['strength'] ?? null, $d['unit']], $id ? [$id] : []));
        if ($dupe) throw ApiError::conflict('This item is already in the list.');
    }

    // ---------- Stock levels ----------

    /** Usable (not finished, not expired) quantity of an item owned by a resident, or by the center when $residentId is null. */
    public static function usable(int $itemId, ?int $residentId): float
    {
        return (float) Db::value('SELECT COALESCE(SUM(quantity_left), 0) FROM stock_batches
             WHERE item_id = ? AND (resident_id <=> ?) AND finished_at IS NULL AND (expiry_date IS NULL OR expiry_date >= ?)',
            [$itemId, $residentId, Util::centerToday()]);
    }

    /** Units a resident uses per day from current prescriptions linked to the item. */
    public static function dailyUse(int $itemId, int $residentId): float
    {
        $today = Util::centerToday();
        $use = 0.0;
        foreach (Db::query('SELECT dose_qty, times_of_day FROM medications
                             WHERE resident_id = ? AND item_id = ? AND dose_qty IS NOT NULL AND active = 1
                               AND start_date <= ? AND (end_date IS NULL OR end_date >= ?)', [$residentId, $itemId, $today, $today]) as $m) {
            $times = is_string($m['times_of_day']) ? json_decode($m['times_of_day'], true) : $m['times_of_day'];
            $use += (float) $m['dose_qty'] * count($times ?: []);
        }
        return $use;
    }

    /**
     * One row per item and owner: how much is left, nearest expiry, value, and for residents
     * with a prescription how many days that lasts.
     */
    public static function overview(): array
    {
        $today = Util::centerToday();
        $s = self::settings();
        $warn = (new \DateTimeImmutable($today))->modify("+{$s['expiryWarnDays']} days")->format('Y-m-d');
        $rows = Db::query(
            "SELECT b.item_id AS itemId, b.resident_id AS residentId, r.full_name AS residentName, r.resident_code AS residentCode, r.status AS residentStatus,
                    SUM(IF(b.expiry_date IS NULL OR b.expiry_date >= ?, b.quantity_left, 0)) AS usable,
                    SUM(IF(b.expiry_date < ?, b.quantity_left, 0)) AS expired,
                    MIN(IF(b.expiry_date >= ?, b.expiry_date, NULL)) AS nextExpiry,
                    SUM(b.quantity_left * COALESCE(b.unit_price, 0)) AS value,
                    COUNT(*) AS batches
               FROM stock_batches b LEFT JOIN residents r ON r.id = b.resident_id
              WHERE b.finished_at IS NULL
              GROUP BY b.item_id, b.resident_id, r.full_name, r.resident_code, r.status",
            [$today, $today, $today]);
        // Residents with a linked prescription but no stock at all still need a row (0 left).
        $prescribed = Db::query(
            "SELECT DISTINCT m.item_id AS itemId, m.resident_id AS residentId, r.full_name AS residentName, r.resident_code AS residentCode, r.status AS residentStatus
               FROM medications m JOIN residents r ON r.id = m.resident_id
              WHERE m.item_id IS NOT NULL AND m.active = 1 AND r.status = 'active'");
        $key = fn ($r) => $r['itemId'] . '|' . ($r['residentId'] ?? 'c');
        $byKey = [];
        foreach ($rows as $r) $byKey[$key($r)] = $r;
        foreach ($prescribed as $p) {
            if (!isset($byKey[$key($p)])) $byKey[$key($p)] = $p + ['usable' => 0, 'expired' => 0, 'nextExpiry' => null, 'value' => 0, 'batches' => 0];
        }
        $items = [];
        foreach (self::items(true) as $i) $items[$i['id']] = $i;
        $out = [];
        foreach ($byKey as $r) {
            $item = $items[$r['itemId']] ?? null;
            if (!$item) continue;
            $usable = (float) $r['usable'];
            $daily = $r['residentId'] ? self::dailyUse((int) $r['itemId'], (int) $r['residentId']) : 0.0;
            $daysLeft = $daily > 0 ? round($usable / $daily, 1) : null;
            $low = $r['residentId']
                ? ($daysLeft !== null && $daysLeft < $s['restockDays'])
                : ($item['minQuantity'] !== null && $usable < $item['minQuantity']);
            $out[] = [
                'itemId' => (int) $r['itemId'], 'item' => $item['label'], 'itemName' => $item['name'], 'unit' => $item['unit'],
                'kind' => $item['kind'], 'categoryId' => (int) $item['categoryId'], 'categoryName' => $item['categoryName'],
                'residentId' => $r['residentId'] ? (int) $r['residentId'] : null, 'residentName' => $r['residentName'], 'residentCode' => $r['residentCode'],
                'usable' => $usable, 'expired' => (float) $r['expired'], 'nextExpiry' => $r['nextExpiry'],
                'expiringSoon' => $r['nextExpiry'] !== null && $r['nextExpiry'] <= $warn,
                'value' => (float) $r['value'], 'batches' => (int) $r['batches'],
                'dailyUse' => $daily ?: null, 'daysLeft' => $daysLeft, 'minQuantity' => $r['residentId'] ? null : $item['minQuantity'], 'low' => $low,
            ];
        }
        usort($out, fn ($a, $b) => [$b['low'], $a['residentId'] === null, $a['residentName'] ?? '', $a['item']] <=> [$a['low'], $b['residentId'] === null, $b['residentName'] ?? '', $b['item']]);
        return ['rows' => $out, 'settings' => $s, 'today' => $today];
    }

    private const BATCH = "SELECT b.id, b.item_id AS itemId, b.resident_id AS residentId, r.full_name AS residentName, b.source,
                                  b.quantity_received AS quantityReceived, b.quantity_left AS quantityLeft, b.unit_price AS unitPrice,
                                  b.lot_number AS lotNumber, b.received_at AS receivedAt, b.expiry_date AS expiryDate, b.opened_at AS openedAt,
                                  b.use_within_days AS useWithinDays,
                                  IF(b.opened_at IS NOT NULL AND b.use_within_days IS NOT NULL, DATE_ADD(b.opened_at, INTERVAL b.use_within_days DAY), NULL) AS useBy,
                                  b.finished_at AS finishedAt, b.brought_by AS broughtBy, b.note, u.full_name AS receivedByName
                             FROM stock_batches b LEFT JOIN residents r ON r.id = b.resident_id LEFT JOIN users u ON u.id = b.received_by";

    private static function batch(?array $b): ?array
    {
        if (!$b) return null;
        foreach (['quantityReceived', 'quantityLeft'] as $k) $b[$k] = (float) $b[$k];
        $b['unitPrice'] = $b['unitPrice'] === null ? null : (float) $b['unitPrice'];
        return $b;
    }

    public static function batches(int $itemId, ?int $residentId, bool $center, bool $includeFinished): array
    {
        $where = ['b.item_id = ?'];
        $params = [$itemId];
        if ($center) $where[] = 'b.resident_id IS NULL';
        elseif ($residentId) { $where[] = 'b.resident_id = ?'; $params[] = $residentId; }
        if (!$includeFinished) $where[] = 'b.finished_at IS NULL';
        return array_map([self::class, 'batch'], Db::query(self::BATCH . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY b.finished_at IS NULL DESC, b.expiry_date IS NULL, b.expiry_date, b.received_at', $params));
    }

    public static function findBatch(int $id): ?array
    {
        return self::batch(Db::one(self::BATCH . ' WHERE b.id = ?', [$id]));
    }

    // ---------- Receiving and other movements ----------

    public static function receive(array $d, array $actor, string $ip): array
    {
        $item = self::findItem($d['itemId']) ?? throw ApiError::badRequest('Choose an item.', [['field' => 'itemId', 'message' => 'Choose an item.']]);
        if (!$item['active']) throw ApiError::conflict('This item is no longer in use.');
        $rid = $d['residentId'] ?? null;
        if ($rid) Residents::assertEditable($rid);
        return Db::transaction(function () use ($d, $item, $rid, $actor, $ip) {
            // A chosen day keeps the current time of day, so the history stays in order.
            $id = Db::insert('INSERT INTO stock_batches (item_id, resident_id, source, quantity_received, quantity_left, unit_price, lot_number, received_at,
                                expiry_date, opened_at, use_within_days, brought_by, note, received_by)
                              VALUES (?, ?, ?, ?, ?, ?, ?, IF(? IS NULL, NOW(), CONCAT(?, \' \', TIME(NOW()))), ?, ?, ?, ?, ?, ?)',
                [$item['id'], $rid, $d['source'], $d['quantity'], $d['quantity'], $d['unitPrice'] ?? null, $d['lotNumber'] ?? null, $d['receivedAt'] ?? null, $d['receivedAt'] ?? null,
                 $d['expiryDate'] ?? null, $d['openedAt'] ?? null, $d['useWithinDays'] ?? null, $d['broughtBy'] ?? null, $d['note'] ?? null, (int) $actor['id']]);
            self::move($item['id'], $id, $rid, 'receive', (float) $d['quantity'], (int) $actor['id'], note: $d['note'] ?? null);
            Audit::record((int) $actor['id'], 'stock.receive', 'stock_batch', $id,
                after: ['item' => $item['label'], 'residentId' => $rid, 'quantity' => $d['quantity'], 'source' => $d['source']], ip: $ip);
            self::afterChange($item['id'], $rid, (int) $actor['id'], received: true);
            return self::findBatch($id);
        });
    }

    /** Physical count: the batch really holds $left. The difference is recorded with the note. */
    public static function count(int $batchId, array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($batchId, $d, $actor, $ip) {
            $b = self::lockBatch($batchId);
            $diff = round((float) $d['quantityLeft'] - $b['quantityLeft'], 2);
            if ($diff == 0.0) return self::findBatch($batchId);
            self::setLeft($b, (float) $d['quantityLeft']);
            self::move($b['itemId'], $batchId, $b['residentId'], 'count', $diff, (int) $actor['id'], reason: 'count', note: $d['note'] ?? null);
            Audit::record((int) $actor['id'], 'stock.count', 'stock_batch', $batchId, ['quantityLeft' => $b['quantityLeft']], ['quantityLeft' => (float) $d['quantityLeft'], 'note' => $d['note'] ?? null], $ip);
            self::afterChange($b['itemId'], $b['residentId'], (int) $actor['id']);
            return self::findBatch($batchId);
        });
    }

    /** Throw away (expired, broken…) or give back to the family. Without a quantity: all that is left. */
    public static function remove(int $batchId, string $kind, array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($batchId, $kind, $d, $actor, $ip) {
            $b = self::lockBatch($batchId);
            $qty = (float) ($d['quantity'] ?? $b['quantityLeft']);
            if ($qty <= 0 || $qty > $b['quantityLeft'] + 0.001) {
                throw ApiError::badRequest('The quantity is more than what is left.', [['field' => 'quantity', 'message' => "At most {$b['quantityLeft']}."]]);
            }
            if ($kind === 'return' && !$b['residentId']) throw ApiError::badRequest('Only a resident\'s own stock can be returned to the family.');
            self::setLeft($b, $b['quantityLeft'] - $qty);
            self::move($b['itemId'], $batchId, $b['residentId'], $kind, -$qty, (int) $actor['id'], reason: $d['reason'] ?? null, note: $d['note'] ?? null);
            Audit::record((int) $actor['id'], "stock.{$kind}", 'stock_batch', $batchId, after: ['quantity' => $qty, 'reason' => $d['reason'] ?? null, 'note' => $d['note'] ?? null], ip: $ip);
            self::afterChange($b['itemId'], $b['residentId'], (int) $actor['id']);
            return self::findBatch($batchId);
        });
    }

    /** A bottle, tube or pack was opened: many must be used within some days after that. */
    public static function open(int $batchId, array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($batchId, $d, $actor, $ip) {
            $b = self::lockBatch($batchId);
            $on = $d['openedAt'] ?? Util::centerToday();
            Db::exec('UPDATE stock_batches SET opened_at = ?, use_within_days = COALESCE(?, use_within_days) WHERE id = ?', [$on, $d['useWithinDays'] ?? null, $batchId]);
            self::move($b['itemId'], $batchId, $b['residentId'], 'open', 0, (int) $actor['id'], note: $d['note'] ?? null);
            Audit::record((int) $actor['id'], 'stock.open', 'stock_batch', $batchId, after: ['openedAt' => $on, 'useWithinDays' => $d['useWithinDays'] ?? null], ip: $ip);
            return self::findBatch($batchId);
        });
    }

    /** Give out supplies (or a medicine outside the dose list) for a resident or for general use. */
    public static function issue(array $d, array $actor, string $ip): array
    {
        $item = self::findItem($d['itemId']) ?? throw ApiError::badRequest('Choose an item.', [['field' => 'itemId', 'message' => 'Choose an item.']]);
        $rid = $d['residentId'] ?? null;
        if ($rid) Residents::assertEditable($rid);
        return Db::transaction(function () use ($d, $item, $rid, $actor, $ip) {
            $available = ($rid ? self::usable($item['id'], $rid) : 0) + self::usable($item['id'], null);
            if ($d['quantity'] > $available + 0.001) {
                throw ApiError::badRequest('Not enough in stock.', [['field' => 'quantity', 'message' => "Only {$available} {$item['unit']} left."]]);
            }
            self::take($item['id'], $rid, (float) $d['quantity'], 'issue', (int) $actor['id'], note: $d['note'] ?? null);
            Audit::record((int) $actor['id'], 'stock.issue', 'stock_item', $item['id'], after: ['residentId' => $rid, 'quantity' => $d['quantity'], 'note' => $d['note'] ?? null], ip: $ip);
            self::afterChange($item['id'], $rid, (int) $actor['id']);
            return ['ok' => true];
        });
    }

    private static function lockBatch(int $id): array
    {
        $b = Db::one('SELECT id, item_id AS itemId, resident_id AS residentId, quantity_left AS quantityLeft, finished_at AS finishedAt FROM stock_batches WHERE id = ? FOR UPDATE', [$id])
            ?? throw ApiError::notFound('Batch not found.');
        $b['itemId'] = (int) $b['itemId'];
        $b['residentId'] = $b['residentId'] === null ? null : (int) $b['residentId'];
        $b['quantityLeft'] = (float) $b['quantityLeft'];
        return $b;
    }

    private static function setLeft(array $b, float $left): void
    {
        $left = max(0.0, round($left, 2));
        Db::exec('UPDATE stock_batches SET quantity_left = ?, finished_at = IF(? <= 0, COALESCE(finished_at, NOW()), NULL) WHERE id = ?', [$left, $left, $b['id']]);
    }

    private static function move(int $itemId, ?int $batchId, ?int $residentId, string $kind, float $qty, ?int $by, bool $fromCenter = false, ?int $doseId = null, ?string $reason = null, ?string $note = null): void
    {
        Db::exec('INSERT INTO stock_movements (item_id, batch_id, resident_id, kind, quantity, from_center, dose_id, reason, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$itemId, $batchId, $residentId, $kind, round($qty, 2), $fromCenter ? 1 : 0, $doseId, $reason, $note, $by]);
    }

    /**
     * Take $qty for a resident (or general use): the resident's own batches first, then center stock,
     * soonest expiry first, never an expired batch. What no batch covers is still recorded (batch NULL)
     * so a missing stock shows up instead of vanishing.
     */
    private static function take(int $itemId, ?int $residentId, float $qty, string $kind, ?int $by, ?int $doseId = null, ?string $note = null): void
    {
        $today = Util::centerToday();
        $left = $qty;
        $owners = $residentId ? [$residentId, null] : [null];
        foreach ($owners as $owner) {
            if ($left <= 0) break;
            $batches = Db::query('SELECT id, item_id AS itemId, resident_id AS residentId, quantity_left AS quantityLeft FROM stock_batches
                                   WHERE item_id = ? AND (resident_id <=> ?) AND finished_at IS NULL AND quantity_left > 0 AND (expiry_date IS NULL OR expiry_date >= ?)
                                   ORDER BY expiry_date IS NULL, expiry_date, received_at, id FOR UPDATE', [$itemId, $owner, $today]);
            foreach ($batches as $b) {
                if ($left <= 0) break;
                $part = min($left, (float) $b['quantityLeft']);
                self::setLeft($b, (float) $b['quantityLeft'] - $part);
                self::move($itemId, (int) $b['id'], $residentId, $kind, -$part, $by, fromCenter: $owner === null && $residentId !== null, doseId: $doseId, note: $note);
                $left = round($left - $part, 2);
            }
        }
        if ($left > 0) self::move($itemId, null, $residentId, $kind, -$left, $by, doseId: $doseId, reason: 'no_stock', note: $note);
    }

    // ---------- Doses ----------

    /**
     * Called when a dose is recorded or corrected. "Given" takes one dose from stock; changing a
     * "given" to refused or missed puts it back. Bottles and tubes (countPerDose off) are not counted.
     */
    public static function onDose(int $medicationId, string $scheduledFor, ?string $before, string $after, int $actorId): void
    {
        $med = Db::one('SELECT m.resident_id AS residentId, m.item_id AS itemId, m.dose_qty AS doseQty, i.count_per_dose AS countPerDose
                          FROM medications m LEFT JOIN stock_items i ON i.id = m.item_id WHERE m.id = ?', [$medicationId]);
        $doseId = (int) Db::value('SELECT id FROM medication_administrations WHERE medication_id = ? AND scheduled_for = ?', [$medicationId, $scheduledFor]);
        $wasGiven = $before === 'given';
        $isGiven = $after === 'given';
        if ($wasGiven && !$isGiven) {
            self::undoDose($doseId, $actorId);
        } elseif ($isGiven && !$wasGiven && $med && $med['itemId'] && $med['doseQty'] !== null && $med['countPerDose']) {
            self::take((int) $med['itemId'], (int) $med['residentId'], (float) $med['doseQty'], 'dose', $actorId, $doseId);
        } else {
            return;
        }
        if ($med && $med['itemId']) self::afterChange((int) $med['itemId'], (int) $med['residentId'], $actorId);
    }

    private static function undoDose(int $doseId, int $actorId): void
    {
        $parts = Db::query("SELECT item_id AS itemId, batch_id AS batchId, resident_id AS residentId, from_center AS fromCenter, SUM(quantity) AS net
                              FROM stock_movements WHERE dose_id = ? AND kind IN ('dose', 'dose_undo')
                             GROUP BY item_id, batch_id, resident_id, from_center HAVING net < 0", [$doseId]);
        foreach ($parts as $p) {
            $back = -(float) $p['net'];
            if ($p['batchId']) {
                $b = self::lockBatch((int) $p['batchId']);
                self::setLeft($b, $b['quantityLeft'] + $back);
            }
            self::move((int) $p['itemId'], $p['batchId'] ? (int) $p['batchId'] : null, $p['residentId'] ? (int) $p['residentId'] : null, 'dose_undo', $back, $actorId,
                fromCenter: (bool) $p['fromCenter'], doseId: $doseId);
        }
    }

    /** medicationId => days the resident's own stock lasts (for the dose checklist), only for matched medicines. */
    public static function daysLeftForMedications(array $medicationIds): array
    {
        if (!$medicationIds) return [];
        $out = [];
        $seen = [];
        foreach (Db::query('SELECT id, resident_id AS residentId, item_id AS itemId FROM medications WHERE id IN (?) AND item_id IS NOT NULL AND dose_qty IS NOT NULL', [$medicationIds]) as $m) {
            $k = $m['itemId'] . '|' . $m['residentId'];
            if (!isset($seen[$k])) {
                $daily = self::dailyUse((int) $m['itemId'], (int) $m['residentId']);
                $seen[$k] = $daily > 0 ? round(self::usable((int) $m['itemId'], (int) $m['residentId']) / $daily, 1) : null;
            }
            $out[(int) $m['id']] = $seen[$k];
        }
        return $out;
    }

    // ---------- Restocking ----------

    /** After any change: open a restock request when stock runs low, close it when it no longer is. */
    private static function afterChange(int $itemId, ?int $residentId, ?int $actorId, bool $received = false): void
    {
        if ($residentId) self::checkResident($itemId, $residentId, $actorId, $received);
        self::checkCenterMinimum($itemId, $actorId);
    }

    private static function openRequest(int $itemId, ?int $residentId): ?array
    {
        return Db::one("SELECT id, status FROM restock_requests WHERE item_id = ? AND (resident_id <=> ?) AND status IN ('open', 'called') ORDER BY id DESC LIMIT 1", [$itemId, $residentId]);
    }

    private static function closeRequest(int $id, ?int $by, string $note): void
    {
        Db::exec("UPDATE restock_requests SET status = 'closed', closed_at = NOW(), closed_by = ?, note = CONCAT_WS(' · ', note, ?) WHERE id = ?", [$by, $note, $id]);
    }

    /**
     * Staff closed the last request by hand (bought it another way, or not needed) and nothing has come in since:
     * don't raise it again, so the family isn't messaged after every dose.
     */
    private static function heldByStaff(int $itemId, ?int $residentId): bool
    {
        $last = Db::one("SELECT closed_manually AS manual, closed_at AS closedAt FROM restock_requests
                          WHERE item_id = ? AND (resident_id <=> ?) AND status IN ('closed', 'cancelled') ORDER BY id DESC LIMIT 1", [$itemId, $residentId]);
        if (!$last || !(int) $last['manual']) return false;
        $received = Db::value('SELECT MAX(received_at) FROM stock_batches WHERE item_id = ? AND (resident_id <=> ?)', [$itemId, $residentId]);
        return $received === null || $received < $last['closedAt'];
    }

    public static function checkResident(int $itemId, int $residentId, ?int $actorId = null, bool $received = false): void
    {
        $daily = self::dailyUse($itemId, $residentId);
        $open = self::openRequest($itemId, $residentId);
        if ($daily <= 0) {
            if ($open) self::closeRequest((int) $open['id'], $actorId, 'Không còn dùng thuốc này');
            return;
        }
        $days = round(self::usable($itemId, $residentId) / $daily, 1);
        $limit = self::settings()['restockDays'];
        if ($days >= $limit) {
            if ($open) self::closeRequest((int) $open['id'], $actorId, $received ? 'Đã nhận thêm' : 'Đủ dùng');
            return;
        }
        if ($open) {
            Db::exec('UPDATE restock_requests SET days_left = ? WHERE id = ?', [$days, $open['id']]);
            return;
        }
        $status = Db::value('SELECT status FROM residents WHERE id = ?', [$residentId]);
        if ($status !== 'active') return;
        if ($days >= 1 && self::heldByStaff($itemId, $residentId)) return;
        $id = Db::insert('INSERT INTO restock_requests (item_id, resident_id, days_left) VALUES (?, ?, ?)', [$itemId, $residentId, $days]);
        $item = self::findItem($itemId);
        $until = (new \DateTimeImmutable(Util::centerToday()))->modify('+' . max(0, (int) floor($days)) . ' days')->format('d/m');
        $n = Notifications::restockNeeded($residentId, $item['kind'] === 'supply' ? 'vật tư' : 'thuốc',
            "{$item['name']}" . ($item['strength'] ? " {$item['strength']}" : '') . " còn khoảng " . str_replace('.', ',', (string) $days) . " ngày (đến {$until}). Gia đình vui lòng mang thêm hoặc liên hệ trung tâm để trung tâm mua giúp.");
        if ($n) Db::exec('UPDATE restock_requests SET notification_id = ? WHERE id = ?', [$n['id'], $id]);
    }

    public static function checkCenterMinimum(int $itemId, ?int $actorId = null): void
    {
        $item = self::findItem($itemId);
        $open = self::openRequest($itemId, null);
        if (!$item || $item['minQuantity'] === null || !$item['active']) {
            if ($open) self::closeRequest((int) $open['id'], $actorId, 'Không theo dõi mức tối thiểu');
            return;
        }
        $left = self::usable($itemId, null);
        if ($left >= $item['minQuantity']) {
            if ($open) self::closeRequest((int) $open['id'], $actorId, 'Đủ mức tối thiểu');
        } elseif (!$open && !self::heldByStaff($itemId, null)) {
            Db::insert('INSERT INTO restock_requests (item_id, resident_id) VALUES (?, NULL)', [$itemId]);
        }
    }

    /** Everything to act on: low stock (with the family follow-up), expired and soon-expiring batches. */
    public static function restock(?array $viewer = null): array
    {
        $s = self::settings();
        $today = Util::centerToday();
        $warn = (new \DateTimeImmutable($today))->modify("+{$s['expiryWarnDays']} days")->format('Y-m-d');
        $rows = Db::query(
            "SELECT q.id, q.item_id AS itemId, q.resident_id AS residentId, q.status, q.days_left AS daysLeft, q.promised_date AS promisedDate, q.note,
                    q.created_at AS createdAt, q.notification_id AS notificationId,
                    r.full_name AS residentName, r.resident_code AS residentCode, r.primary_nurse_id AS primaryNurseId, pn.full_name AS primaryNurseName,
                    b.code AS bedCode,
                    (SELECT COUNT(*) FROM notification_recipients nr WHERE nr.notification_id = q.notification_id) AS familyNotified,
                    (SELECT MIN(nr.read_at) FROM notification_recipients nr WHERE nr.notification_id = q.notification_id) AS familySeenAt,
                    c.called_at AS calledAt, c.outcome AS callOutcome, c.contact_name AS calledContact, c.note AS callNote, cu.full_name AS calledByName,
                    TIMESTAMPDIFF(HOUR, q.created_at, NOW()) AS hoursOpen
               FROM restock_requests q
               LEFT JOIN residents r ON r.id = q.resident_id
               LEFT JOIN users pn ON pn.id = r.primary_nurse_id
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id
               LEFT JOIN beds b ON b.id = ba.bed_id
               LEFT JOIN family_calls c ON c.id = q.call_id
               LEFT JOIN users cu ON cu.id = c.called_by
              WHERE q.status IN ('open', 'called')
              ORDER BY q.resident_id IS NULL, q.days_left, q.created_at");
        $items = [];
        foreach (self::items(true) as $i) $items[$i['id']] = $i;
        foreach ($rows as &$r) {
            $item = $items[$r['itemId']];
            $r['item'] = $item['label'];
            $r['kind'] = $item['kind'];
            $r['unit'] = $item['unit'];
            if ($r['residentId']) {
                $daily = self::dailyUse((int) $r['itemId'], (int) $r['residentId']);
                $r['usable'] = self::usable((int) $r['itemId'], (int) $r['residentId']);
                $r['daysLeft'] = $daily > 0 ? round($r['usable'] / $daily, 1) : null;
                $r['centerUsable'] = self::usable((int) $r['itemId'], null);
            } else {
                $r['usable'] = self::usable((int) $r['itemId'], null);
                $r['minQuantity'] = $item['minQuantity'];
            }
            $r['familyNotified'] = (int) $r['familyNotified'];
            // The nurse calls when the family has not opened the message in time (or nobody could get it).
            $r['callDue'] = $r['residentId'] !== null && $r['status'] === 'open' && !$r['familySeenAt']
                && ((int) $r['hoursOpen'] >= $s['restockCallHours'] || $r['familyNotified'] === 0);
            $r['mine'] = $viewer && (int) $r['primaryNurseId'] === (int) $viewer['id'];
        }
        unset($r);
        $expiring = array_map([self::class, 'batch'], Db::query(self::BATCH . "
              WHERE b.finished_at IS NULL AND b.quantity_left > 0 AND (b.expiry_date <= ?
                    OR (b.opened_at IS NOT NULL AND b.use_within_days IS NOT NULL AND DATE_ADD(b.opened_at, INTERVAL b.use_within_days DAY) <= ?))
              ORDER BY LEAST(COALESCE(b.expiry_date, '9999-12-31'), COALESCE(DATE_ADD(b.opened_at, INTERVAL b.use_within_days DAY), '9999-12-31'))", [$warn, $warn]));
        foreach ($expiring as &$b) {
            $b['item'] = $items[$b['itemId']]['label'];
            $b['unit'] = $items[$b['itemId']]['unit'];
            $b['until'] = min(array_filter([$b['expiryDate'], $b['useBy']]));
            $b['expired'] = $b['until'] < $today;
        }
        unset($b);
        return ['requests' => $rows, 'expiring' => $expiring, 'settings' => $s, 'today' => $today];
    }

    /** A nurse phoned the family about a restock request. */
    public static function logCall(int $requestId, array $d, array $actor, string $ip): array
    {
        $q = Db::one('SELECT id, resident_id AS residentId, item_id AS itemId FROM restock_requests WHERE id = ?', [$requestId]) ?? throw ApiError::notFound('Request not found.');
        if (!$q['residentId']) throw ApiError::badRequest('This request is for center stock; there is no family to call.');
        return Db::transaction(function () use ($q, $d, $actor, $ip) {
            $call = Calls::log((int) $q['residentId'], [...$d, 'reason' => 'medicine'], $actor, $ip);
            Db::exec("UPDATE restock_requests SET status = 'called', call_id = ?, promised_date = ?, note = COALESCE(?, note) WHERE id = ?",
                [$call['id'], $d['promisedDate'] ?? null, $d['note'] ?? null, $q['id']]);
            return ['call' => $call];
        });
    }

    public static function closeByStaff(int $requestId, string $status, ?string $note, array $actor, string $ip): array
    {
        $q = Db::one("SELECT id FROM restock_requests WHERE id = ? AND status IN ('open', 'called')", [$requestId]) ?? throw ApiError::notFound('Request not found or already closed.');
        Db::exec('UPDATE restock_requests SET status = ?, closed_at = NOW(), closed_by = ?, closed_manually = 1, note = CONCAT_WS(\' · \', note, ?) WHERE id = ?', [$status, (int) $actor['id'], $note, $q['id']]);
        Audit::record((int) $actor['id'], "stock.restock_{$status}", 'restock_request', (int) $q['id'], after: ['note' => $note], ip: $ip);
        return ['ok' => true];
    }

    /** Numbers for the menu badge. */
    public static function counts(array $viewer): array
    {
        $r = self::restock($viewer);
        return [
            'low' => count($r['requests']),
            'callDue' => count(array_filter($r['requests'], fn ($q) => $q['callDue'])),
            'expiring' => count($r['expiring']),
        ];
    }

    /** Safety net: re-check every prescribed item once an hour (stock can also run low by days passing with expiry). */
    public static function sweepIfDue(): void
    {
        $dir = \App\Config::get('var_dir');
        $stamp = $dir . '/stock-sweep.txt';
        $last = is_file($stamp) ? (int) @file_get_contents($stamp) : 0;
        if (time() - $last < 3600) return;
        if (!is_dir($dir)) @mkdir($dir, 0750, true);
        @file_put_contents($stamp, (string) time(), LOCK_EX);
        try {
            foreach (Db::query("SELECT DISTINCT m.item_id, m.resident_id FROM medications m JOIN residents r ON r.id = m.resident_id
                                 WHERE m.item_id IS NOT NULL AND m.active = 1 AND r.status = 'active'") as $p) {
                Db::transaction(fn () => self::checkResident((int) $p['item_id'], (int) $p['resident_id']));
            }
            foreach (Db::query('SELECT id FROM stock_items WHERE min_quantity IS NOT NULL AND active = 1') as $i) Db::transaction(fn () => self::checkCenterMinimum((int) $i['id']));
        } catch (\Throwable $e) {
            error_log('Stock check failed: ' . $e->getMessage());
        }
    }

    // ---------- History and reports ----------

    public static function movements(array $q): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($q['itemId'])) { $where[] = 'm.item_id = ?'; $params[] = $q['itemId']; }
        if (!empty($q['residentId'])) { $where[] = 'm.resident_id = ?'; $params[] = $q['residentId']; }
        if (!empty($q['kind'])) { $where[] = 'm.kind = ?'; $params[] = $q['kind']; }
        if (!empty($q['from'])) { $where[] = 'm.created_at >= ?'; $params[] = $q['from']; }
        if (!empty($q['to'])) { $where[] = 'm.created_at < ? + INTERVAL 1 DAY'; $params[] = $q['to']; }
        if (!empty($q['fromCenter'])) $where[] = 'm.from_center = 1';
        $w = implode(' AND ', $where);
        $total = (int) Db::value("SELECT COUNT(*) FROM stock_movements m WHERE {$w}", $params);
        $size = (int) ($q['pageSize'] ?? 50);
        $page = max(1, (int) ($q['page'] ?? 1));
        $rows = Db::query(
            "SELECT m.id, m.item_id AS itemId, m.batch_id AS batchId, m.resident_id AS residentId, r.full_name AS residentName, m.kind, m.quantity,
                    m.from_center AS fromCenter, m.reason, m.note, m.created_at AS createdAt, u.full_name AS byName,
                    b.unit_price AS unitPrice, b.expiry_date AS expiryDate, b.lot_number AS lotNumber
               FROM stock_movements m LEFT JOIN residents r ON r.id = m.resident_id LEFT JOIN users u ON u.id = m.created_by
               LEFT JOIN stock_batches b ON b.id = m.batch_id
              WHERE {$w} ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?", [...$params, $size, ($page - 1) * $size]);
        $items = [];
        foreach (self::items(true) as $i) $items[$i['id']] = $i;
        foreach ($rows as &$r) {
            $r['item'] = $items[$r['itemId']]['label'] ?? '';
            $r['quantity'] = (float) $r['quantity'];
            $r['fromCenter'] = (bool) $r['fromCenter'];
            $r['unitPrice'] = $r['unitPrice'] === null ? null : (float) $r['unitPrice'];
        }
        unset($r);
        return ['rows' => $rows, 'meta' => ['page' => $page, 'pageSize' => $size, 'total' => $total, 'totalPages' => max(1, (int) ceil($total / $size))]];
    }

    /** Center stock used for each resident: what to ask the family to replace or pay for. */
    public static function covered(?string $from, ?string $to): array
    {
        $where = ['m.from_center = 1'];
        $params = [];
        if ($from) { $where[] = 'm.created_at >= ?'; $params[] = $from; }
        if ($to) { $where[] = 'm.created_at < ? + INTERVAL 1 DAY'; $params[] = $to; }
        $rows = Db::query(
            'SELECT m.resident_id AS residentId, r.full_name AS residentName, r.resident_code AS residentCode, m.item_id AS itemId,
                    -SUM(m.quantity) AS quantity, -SUM(m.quantity * COALESCE(b.unit_price, 0)) AS value,
                    SUM(b.unit_price IS NULL) AS unpriced, MIN(m.created_at) AS firstAt, MAX(m.created_at) AS lastAt
               FROM stock_movements m JOIN residents r ON r.id = m.resident_id LEFT JOIN stock_batches b ON b.id = m.batch_id
              WHERE ' . implode(' AND ', $where) . '
              GROUP BY m.resident_id, r.full_name, r.resident_code, m.item_id HAVING quantity > 0
              ORDER BY r.full_name', $params);
        $items = [];
        foreach (self::items(true) as $i) $items[$i['id']] = $i;
        foreach ($rows as &$r) {
            $r['item'] = $items[$r['itemId']]['label'] ?? '';
            $r['quantity'] = (float) $r['quantity'];
            $r['value'] = (float) $r['value'];
            $r['unpriced'] = (int) $r['unpriced'] > 0;
        }
        unset($r);
        return $rows;
    }

    // ---------- Matching prescriptions to items ----------

    /** Current medicines of active residents, with the item they use (or a suggested one). */
    public static function matchList(): array
    {
        $items = self::items();
        $folded = array_map(fn ($i) => ['i' => $i, 'name' => Labels::fold($i['name']), 'full' => Labels::fold($i['name'] . ' ' . ($i['strength'] ?? ''))], array_filter($items, fn ($i) => $i['kind'] === 'medicine'));
        $rows = Db::query(
            "SELECT m.id, m.name, m.dosage, m.route, m.times_of_day AS timesOfDay, m.item_id AS itemId, m.dose_qty AS doseQty,
                    r.id AS residentId, r.full_name AS residentName, r.resident_code AS residentCode
               FROM medications m JOIN residents r ON r.id = m.resident_id
              WHERE m.active = 1 AND r.status IN ('active', 'hospital')
              ORDER BY m.item_id IS NOT NULL, m.name, r.full_name");
        foreach ($rows as &$r) {
            $r['timesOfDay'] = is_string($r['timesOfDay']) ? json_decode($r['timesOfDay'], true) : $r['timesOfDay'];
            $r['doseQty'] = $r['doseQty'] === null ? null : (float) $r['doseQty'];
            $r['suggestion'] = null;
            if (!$r['itemId']) {
                $name = Labels::fold($r['name']);
                $best = null;
                foreach ($folded as $f) {
                    $score = $name === $f['full'] ? 3 : (str_contains($name, $f['full']) ? 2 : (str_contains($name, $f['name']) || str_contains($f['name'], $name) ? 1 : 0));
                    if ($score && (!$best || $score > $best[0])) $best = [$score, $f['i']['id']];
                }
                $r['suggestion'] = $best ? $best[1] : null;
                // "2 viên", "1/2 viên", "0,5 ml": a starting guess for the dose amount. "5 mg" is a strength, not a count.
                $units = '(?:viên|vien|gói|goi|ống|ong|ml|giọt|giot|miếng|mieng|nhát|nhat|xịt|xit|cái|cai)';
                if (preg_match('#^\s*(\d+)\s*/\s*(\d+)\s*' . $units . '#iu', $r['dosage'], $m) && (int) $m[2] > 0) $r['suggestedQty'] = round((int) $m[1] / (int) $m[2], 2);
                elseif (preg_match('#^\s*(\d+(?:[.,]\d+)?)\s*' . $units . '#iu', $r['dosage'], $m)) $r['suggestedQty'] = (float) str_replace(',', '.', $m[1]);
            }
        }
        unset($r);
        return ['medications' => $rows, 'items' => $items];
    }

    public static function linkMedication(int $medicationId, array $d, array $actor, string $ip): array
    {
        $med = Db::one('SELECT id, resident_id AS residentId, item_id AS itemId, dose_qty AS doseQty FROM medications WHERE id = ?', [$medicationId]) ?? throw ApiError::notFound('Medicine not found.');
        if ($d['itemId'] !== null) {
            $item = self::findItem($d['itemId']) ?? throw ApiError::badRequest('Choose an item.', [['field' => 'itemId', 'message' => 'Choose an item.']]);
            if ($item['kind'] !== 'medicine') throw ApiError::badRequest('Choose a medicine, not a supply.', [['field' => 'itemId', 'message' => 'Choose a medicine.']]);
        }
        return Db::transaction(function () use ($med, $d, $actor, $ip) {
            Db::exec('UPDATE medications SET item_id = ?, dose_qty = ? WHERE id = ?', [$d['itemId'], $d['itemId'] === null ? null : $d['doseQty'], $med['id']]);
            Audit::record((int) $actor['id'], 'medication.stock_link', 'medication', (int) $med['id'],
                ['itemId' => $med['itemId'], 'doseQty' => $med['doseQty']], ['itemId' => $d['itemId'], 'doseQty' => $d['doseQty']], $ip);
            if ($med['itemId'] && (int) $med['itemId'] !== $d['itemId']) self::checkResident((int) $med['itemId'], (int) $med['residentId'], (int) $actor['id']);
            if ($d['itemId']) self::checkResident($d['itemId'], (int) $med['residentId'], (int) $actor['id']);
            return ['id' => (int) $med['id'], 'itemId' => $d['itemId'], 'doseQty' => $d['doseQty']];
        });
    }
}
