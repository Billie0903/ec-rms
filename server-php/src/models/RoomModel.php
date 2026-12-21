<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;
use App\Util;

/** Settings, rooms, beds and bed assignments (placements). */
final class RoomModel
{
    // ---------- Settings ----------

    private const SETTING_KEYS = ['maxRooms' => 'max_rooms', 'licensedCapacity' => 'licensed_capacity', 'bedHoldsEnabled' => 'bed_holds_enabled', 'nurseTarget' => 'nurse_target', 'photoRetentionDays' => 'photo_retention_days',
        'restockDays' => 'restock_days', 'restockCallHours' => 'restock_call_hours', 'expiryWarnDays' => 'expiry_warn_days'];

    public static function getSettings(): array
    {
        $byKey = [];
        foreach (Db::query('SELECT setting_key, value FROM settings') as $r) $byKey[$r['setting_key']] = $r['value'];
        return [
            'maxRooms' => Util::num($byKey['max_rooms'] ?? 21),
            'licensedCapacity' => Util::num($byKey['licensed_capacity'] ?? 75),
            'bedHoldsEnabled' => ($byKey['bed_holds_enabled'] ?? '0') === '1',
            'nurseTarget' => Util::num($byKey['nurse_target'] ?? 8),
            // Photo updates for families are deleted this many days after they were posted.
            'photoRetentionDays' => Util::num($byKey['photo_retention_days'] ?? 7),
            // Stock: "running low" below this many days, nurse calls the family after this many hours unread,
            // batches flagged this many days before they expire.
            'restockDays' => Util::num($byKey['restock_days'] ?? 7),
            'restockCallHours' => Util::num($byKey['restock_call_hours'] ?? 24),
            'expiryWarnDays' => Util::num($byKey['expiry_warn_days'] ?? 30),
        ];
    }

    public static function saveSettings(array $values, int $userId): void
    {
        foreach ($values as $name => $value) {
            if ($value === null || !isset(self::SETTING_KEYS[$name])) continue;
            $stored = is_bool($value) ? ($value ? '1' : '0') : (string) $value;
            Db::exec('INSERT INTO settings (setting_key, value, updated_by) VALUES (?, ?, ?)
                      ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)',
                [self::SETTING_KEYS[$name], $stored, $userId]);
        }
    }

    // ---------- Rooms ----------

    private const ROOM_COLUMNS = 'rm.id, rm.code, rm.name, rm.room_type AS roomType, rm.floor, rm.zone, rm.note, rm.status';

    public static function listRooms(): array
    {
        $rooms = Db::query('SELECT ' . self::ROOM_COLUMNS . ' FROM rooms rm ORDER BY rm.zone IS NULL, rm.zone, rm.floor, rm.code');
        $beds = Db::query(
            "SELECT b.id, b.room_id AS roomId, b.position, b.code, b.status, b.note,
                    r.id AS residentId, r.full_name AS residentName, r.resident_code AS residentCode, r.gender AS residentGender,
                    r.status AS residentStatus, " . Util::residentPhotoUrlSql() . " AS residentPhotoUrl, ba.start_at AS since
               FROM beds b
               LEFT JOIN bed_assignments ba ON ba.current_bed = b.id
               LEFT JOIN residents r ON r.id = ba.resident_id
              WHERE b.status <> 'removed'
              ORDER BY b.room_id, b.position");
        $byRoom = [];
        foreach ($beds as $b) {
            $byRoom[$b['roomId']][] = [
                'id' => $b['id'], 'position' => $b['position'], 'code' => $b['code'], 'status' => $b['status'], 'note' => $b['note'],
                'occupant' => $b['residentId'] ? ['id' => $b['residentId'], 'fullName' => $b['residentName'], 'code' => $b['residentCode'], 'gender' => $b['residentGender'],
                    'status' => $b['residentStatus'], 'photoUrl' => $b['residentPhotoUrl'], 'since' => $b['since']] : null,
            ];
        }
        return array_map(fn ($room) => [...$room, 'beds' => $byRoom[$room['id']] ?? []], $rooms);
    }

    public static function findRoom(int $id, bool $lock = false): ?array
    {
        return Db::one('SELECT ' . self::ROOM_COLUMNS . ' FROM rooms rm WHERE rm.id = ?' . ($lock ? ' FOR UPDATE' : ''), [$id]);
    }

    public static function findRoomWithBeds(int $id): ?array
    {
        foreach (self::listRooms() as $r) if ((int) $r['id'] === $id) return $r;
        return null;
    }

    public static function countOpenRooms(): int
    {
        return (int) Db::value("SELECT COUNT(*) FROM rooms WHERE status = 'open'");
    }

    public static function createRoom(array $d): int
    {
        return Db::insert('INSERT INTO rooms (code, name, room_type, floor, zone, note) VALUES (?, ?, ?, ?, ?, ?)',
            [$d['code'], $d['name'] ?? null, $d['roomType'], $d['floor'] ?? null, $d['zone'] ?? null, $d['note'] ?? null]);
    }

    public static function updateRoom(int $id, array $d): void
    {
        $map = ['code' => 'code', 'name' => 'name', 'roomType' => 'room_type', 'floor' => 'floor', 'zone' => 'zone', 'note' => 'note', 'status' => 'status'];
        $keys = array_values(array_filter(array_keys($map), fn ($k) => array_key_exists($k, $d)));
        if (!$keys) return;
        Db::exec('UPDATE rooms SET ' . implode(', ', array_map(fn ($k) => "{$map[$k]} = ?", $keys)) . ' WHERE id = ?',
            [...array_map(fn ($k) => $d[$k], $keys), $id]);
    }

    // ---------- Beds ----------

    /** All beds of a room, removed ones included, with whoever is in them now. */
    public static function bedsOfRoom(int $roomId, bool $lock = false): array
    {
        return Db::query(
            'SELECT b.id, b.position, b.code, b.status, ba.resident_id AS residentId, r.full_name AS residentName
               FROM beds b
               LEFT JOIN bed_assignments ba ON ba.current_bed = b.id
               LEFT JOIN residents r ON r.id = ba.resident_id
              WHERE b.room_id = ? ORDER BY b.position' . ($lock ? ' FOR UPDATE' : ''),
            [$roomId]);
    }

    public static function insertBed(int $roomId, int $position, string $code): void
    {
        Db::exec('INSERT INTO beds (room_id, position, code) VALUES (?, ?, ?)', [$roomId, $position, $code]);
    }

    public static function setBedStatus(int $id, string $status): void
    {
        Db::exec('UPDATE beds SET status = ? WHERE id = ?', [$status, $id]);
    }

    public static function updateBed(int $id, array $d): void
    {
        $sets = [];
        $params = [];
        if (array_key_exists('status', $d)) { $sets[] = 'status = ?'; $params[] = $d['status']; }
        if (array_key_exists('note', $d)) { $sets[] = 'note = ?'; $params[] = $d['note']; }
        if (!$sets) return;
        Db::exec('UPDATE beds SET ' . implode(', ', $sets) . ' WHERE id = ?', [...$params, $id]);
    }

    public static function renameBeds(int $roomId, string $roomCode): void
    {
        Db::exec("UPDATE beds SET code = CONCAT(?, '-', position) WHERE room_id = ?", [$roomCode, $roomId]);
    }

    /** One bed with its room and current occupant; FOR UPDATE inside a placement. */
    public static function findBed(int $id, bool $lock = false): ?array
    {
        return Db::one(
            'SELECT b.id, b.code, b.status, b.room_id AS roomId, rm.code AS roomCode, rm.status AS roomStatus,
                    ba.resident_id AS occupantId
               FROM beds b JOIN rooms rm ON rm.id = b.room_id
               LEFT JOIN bed_assignments ba ON ba.current_bed = b.id
              WHERE b.id = ?' . ($lock ? ' FOR UPDATE' : ''),
            [$id]);
    }

    // ---------- Placements ----------

    public static function currentPlacement(int $residentId): ?array
    {
        return Db::one(
            'SELECT ba.id, ba.bed_id AS bedId, b.code AS bedCode, b.room_id AS roomId
               FROM bed_assignments ba JOIN beds b ON b.id = ba.bed_id
              WHERE ba.current_resident = ?',
            [$residentId]);
    }

    /** Residents currently in a room, other than the one being placed. */
    public static function roommates(int $roomId, int $excludeResidentId): array
    {
        return Db::query(
            'SELECT r.id, r.full_name AS fullName, r.gender
               FROM bed_assignments ba JOIN beds b ON b.id = ba.bed_id JOIN residents r ON r.id = ba.resident_id
              WHERE b.room_id = ? AND ba.end_at IS NULL AND r.id <> ?',
            [$roomId, $excludeResidentId]);
    }

    public static function countCurrentPlacements(): int
    {
        return (int) Db::value('SELECT COUNT(*) FROM bed_assignments WHERE end_at IS NULL');
    }

    public static function startPlacement(int $residentId, int $bedId, ?string $note, bool $genderWarning, int $createdBy): int
    {
        return Db::insert('INSERT INTO bed_assignments (resident_id, bed_id, note, gender_warning, created_by) VALUES (?, ?, ?, ?, ?)',
            [$residentId, $bedId, $note, $genderWarning ? 1 : 0, $createdBy]);
    }

    public static function endPlacement(int $id, string $reason, int $endedBy): void
    {
        Db::exec('UPDATE bed_assignments SET end_at = NOW(), end_reason = ?, ended_by = ? WHERE id = ? AND end_at IS NULL', [$reason, $endedBy, $id]);
    }

    public static function placementHistory(int $residentId): array
    {
        $rows = Db::query(
            'SELECT ba.id, b.code AS bedCode, rm.code AS roomCode, rm.room_type AS roomType,
                    ba.start_at AS startAt, ba.end_at AS endAt, ba.end_reason AS endReason, ba.note,
                    ba.gender_warning AS genderWarning, cu.full_name AS createdByName
               FROM bed_assignments ba
               JOIN beds b ON b.id = ba.bed_id JOIN rooms rm ON rm.id = b.room_id
               LEFT JOIN users cu ON cu.id = ba.created_by
              WHERE ba.resident_id = ?
              ORDER BY ba.start_at DESC, ba.id DESC',
            [$residentId]);
        return array_map(fn ($r) => [...$r, 'genderWarning' => (bool) $r['genderWarning']], $rows);
    }
}
