<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Permissions;
use App\Util;

/**
 * "Nhật ký công việc": who did what, read from the records staff already make
 * (doses, vital signs, care notes, family calls, photos) plus the change history
 * in the audit log (edits, deletions, dose corrections, medicine changes).
 *
 * Admin, head nurse and pharmacist see everyone (permission carelog.read_all);
 * other clinical staff see only their own log.
 */
final class CareLog
{
    public const TYPES = ['doses', 'vitals', 'notes', 'calls', 'photos', 'changes'];
    private const MAX_DAYS = 31;
    private const MAX_ITEMS = 1500;

    /** Audit actions shown under "changes". */
    private const CHANGE_ACTIONS = [
        'dose.correct',
        'medication.create', 'medication.update', 'medication.stop',
        'allergy.create', 'allergy.update', 'allergy.delete',
        'condition.update', 'condition.delete',
        'care_note.update', 'care_note.delete',
        'schedule.update', 'schedule.delete',
    ];

    public static function get(array $q, array $viewer): array
    {
        $today = Util::centerToday();
        $to = $q['to'] ?? $today;
        $from = $q['from'] ?? $to;
        if ($from > $to) [$from, $to] = [$to, $from];
        $days = (int) (new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days + 1;
        if ($days > self::MAX_DAYS) {
            throw ApiError::badRequest('Choose at most 31 days.', [['field' => 'from', 'message' => 'At most 31 days.']]);
        }

        $all = Permissions::can($viewer['role'], 'carelog.read_all');
        $userId = $all ? ($q['userId'] ?? null) : (int) $viewer['id'];
        $type = $q['type'] ?? 'all';
        $types = $type === 'all' ? self::TYPES : [$type];

        $start = "{$from} 00:00:00";
        $end = (new \DateTimeImmutable($to))->modify('+1 day')->format('Y-m-d') . ' 00:00:00';

        $items = [];
        foreach ($types as $t) {
            $items = [...$items, ...[self::class, $t]($start, $end, $userId)];
        }
        usort($items, fn ($a, $b) => strcmp($b['at'], $a['at']) ?: strcmp($a['type'], $b['type']));
        $truncated = count($items) > self::MAX_ITEMS;
        if ($truncated) $items = array_slice($items, 0, self::MAX_ITEMS);
        self::addResidentNames($items);

        $person = $userId ? Db::one('SELECT id, full_name AS fullName, role FROM users WHERE id = ?', [$userId]) : null;
        if ($userId && !$person) throw ApiError::notFound('Staff member not found.');

        return [
            'from' => $from, 'to' => $to, 'today' => $today, 'type' => $type,
            'canSeeAll' => $all,
            'user' => $person,
            'staff' => $all ? self::staffList() : [],
            'summary' => self::summary($start, $end, $userId),
            'gaps' => $to <= $today && $to >= Util::dayBefore($today) ? self::gaps($to, $today, $person) : null,
            'items' => $items,
            'truncated' => $truncated,
        ];
    }

    /** Clinical staff to choose from (active first, then former staff who still appear in old logs). */
    private static function staffList(): array
    {
        return Db::query(
            "SELECT id, full_name AS fullName, role, status FROM users
              WHERE role IN (?) ORDER BY status <> 'active', FIELD(role, 'head_nurse', 'nurse', 'pharmacist', 'admin'), full_name",
            [Permissions::CLINICAL_ROLES]);
    }

    private static function by(string $column, ?int $userId, array &$params): string
    {
        if (!$userId) return '';
        $params[] = $userId;
        return " AND {$column} = ?";
    }

    // ---------- Sources ----------

    private static function doses(string $start, string $end, ?int $userId): array
    {
        $params = [$start, $end];
        $rows = Db::query(
            "SELECT d.id, d.recorded_at AS at, d.status, d.note, d.scheduled_for AS scheduledFor,
                    m.id AS medicationId, m.name AS medicine, m.dosage, m.resident_id AS residentId,
                    d.recorded_by AS actorId, u.full_name AS actorName, u.role AS actorRole
               FROM medication_administrations d
               JOIN medications m ON m.id = d.medication_id
               LEFT JOIN users u ON u.id = d.recorded_by
              WHERE d.recorded_at >= ? AND d.recorded_at < ?" . self::by('d.recorded_by', $userId, $params) . '
              ORDER BY d.recorded_at DESC LIMIT ' . (self::MAX_ITEMS + 1),
            $params);
        return array_map(fn ($r) => ['type' => 'doses', ...$r], $rows);
    }

    private static function vitals(string $start, string $end, ?int $userId): array
    {
        $params = [$start, $end];
        $rows = Db::query(
            "SELECT v.id, v.created_at AS at, v.measured_at AS measuredAt, v.bp_systolic AS bpSystolic, v.bp_diastolic AS bpDiastolic,
                    v.pulse, v.temperature_c AS temperatureC, v.spo2, v.weight_kg AS weightKg, v.blood_sugar_mmol AS bloodSugarMmol,
                    v.resident_id AS residentId, v.recorded_by AS actorId, u.full_name AS actorName, u.role AS actorRole
               FROM vital_signs v LEFT JOIN users u ON u.id = v.recorded_by
              WHERE v.created_at >= ? AND v.created_at < ?" . self::by('v.recorded_by', $userId, $params) . '
              ORDER BY v.created_at DESC LIMIT ' . (self::MAX_ITEMS + 1),
            $params);
        foreach ($rows as &$r) foreach (['temperatureC', 'weightKg', 'bloodSugarMmol'] as $k) $r[$k] = Util::num($r[$k]);
        return array_map(fn ($r) => ['type' => 'vitals', ...$r], $rows);
    }

    private static function notes(string $start, string $end, ?int $userId): array
    {
        $params = [$start, $end];
        $rows = Db::query(
            "SELECT n.id, n.created_at AS at, n.category, n.note, n.visible_to_family AS visibleToFamily,
                    n.updated_at > n.created_at + INTERVAL 1 MINUTE AS edited, n.updated_at AS updatedAt,
                    n.resident_id AS residentId, n.author_id AS actorId, u.full_name AS actorName, u.role AS actorRole
               FROM care_notes n LEFT JOIN users u ON u.id = n.author_id
              WHERE n.created_at >= ? AND n.created_at < ?" . self::by('n.author_id', $userId, $params) . '
              ORDER BY n.created_at DESC LIMIT ' . (self::MAX_ITEMS + 1),
            $params);
        foreach ($rows as &$r) { $r['visibleToFamily'] = (bool) $r['visibleToFamily']; $r['edited'] = (bool) $r['edited']; }
        return array_map(fn ($r) => ['type' => 'notes', ...$r], $rows);
    }

    private static function calls(string $start, string $end, ?int $userId): array
    {
        $params = [$start, $end];
        $rows = Db::query(
            "SELECT c.id, c.called_at AS at, c.contact_name AS contactName, c.reason, c.outcome, c.note,
                    c.resident_id AS residentId, c.called_by AS actorId, u.full_name AS actorName, u.role AS actorRole
               FROM family_calls c LEFT JOIN users u ON u.id = c.called_by
              WHERE c.called_at >= ? AND c.called_at < ?" . self::by('c.called_by', $userId, $params) . '
              ORDER BY c.called_at DESC LIMIT ' . (self::MAX_ITEMS + 1),
            $params);
        return array_map(fn ($r) => ['type' => 'calls', ...$r], $rows);
    }

    /** From the audit log: the photo itself may already be deleted (photos are kept a few days). */
    private static function photos(string $start, string $end, ?int $userId): array
    {
        return array_map(fn ($r) => ['type' => 'photos', 'id' => $r['id'], 'at' => $r['at'], 'residentId' => $r['after']['residentId'] ?? null,
            'actorId' => $r['actorId'], 'actorName' => $r['actorName'], 'actorRole' => $r['actorRole']],
            self::audit(['photo_update.create'], $start, $end, $userId));
    }

    private static function changes(string $start, string $end, ?int $userId): array
    {
        return array_map(function ($r) {
            $residentId = $r['after']['residentId'] ?? $r['before']['residentId'] ?? ($r['entityType'] === 'resident' ? $r['entityId'] : null);
            return ['type' => 'changes', 'id' => $r['id'], 'at' => $r['at'], 'action' => $r['action'], 'entityType' => $r['entityType'],
                'entityId' => $r['entityId'], 'residentId' => $residentId, 'before' => $r['before'], 'after' => $r['after'],
                'actorId' => $r['actorId'], 'actorName' => $r['actorName'], 'actorRole' => $r['actorRole']];
        }, self::audit(self::CHANGE_ACTIONS, $start, $end, $userId));
    }

    private static function audit(array $actions, string $start, string $end, ?int $userId): array
    {
        $params = [$actions, $start, $end];
        $rows = Db::query(
            "SELECT a.id, a.created_at AS at, a.action, a.entity_type AS entityType, a.entity_id AS entityId,
                    a.before_data AS beforeData, a.after_data AS afterData,
                    a.actor_user_id AS actorId, u.full_name AS actorName, u.role AS actorRole
               FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
              WHERE a.action IN (?) AND a.created_at >= ? AND a.created_at < ?" . self::by('a.actor_user_id', $userId, $params) . '
              ORDER BY a.created_at DESC LIMIT ' . (self::MAX_ITEMS + 1),
            $params);
        foreach ($rows as &$r) {
            $r['before'] = $r['beforeData'] === null ? null : json_decode((string) $r['beforeData'], true);
            $r['after'] = $r['afterData'] === null ? null : json_decode((string) $r['afterData'], true);
            unset($r['beforeData'], $r['afterData']);
        }
        return $rows;
    }

    private static function addResidentNames(array &$items): void
    {
        $ids = array_values(array_unique(array_filter(array_map(fn ($i) => $i['residentId'] ?? null, $items))));
        if (!$ids) return;
        $names = [];
        foreach (Db::query(
            'SELECT r.id, r.full_name AS fullName, b.code AS bedCode FROM residents r
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id LEFT JOIN beds b ON b.id = ba.bed_id
              WHERE r.id IN (?)', [$ids]) as $r) $names[$r['id']] = $r;
        foreach ($items as &$i) {
            $r = $names[$i['residentId'] ?? 0] ?? null;
            $i['residentName'] = $r['fullName'] ?? null;
            $i['bedCode'] = $r['bedCode'] ?? null;
        }
    }

    // ---------- Totals per staff member ----------

    private static function summary(string $start, string $end, ?int $userId): array
    {
        $rows = [];
        $add = function (array $counts, string $key) use (&$rows) {
            foreach ($counts as $c) {
                $id = (int) $c['userId'];
                $rows[$id] ??= ['userId' => $id, 'fullName' => $c['fullName'], 'role' => $c['role'],
                    'dosesGiven' => 0, 'dosesRefused' => 0, 'dosesMissed' => 0, 'vitals' => 0, 'notes' => 0, 'calls' => 0, 'photos' => 0, 'changes' => 0];
                if ($key === 'doses') {
                    $rows[$id]['dosesGiven'] += (int) $c['given'];
                    $rows[$id]['dosesRefused'] += (int) $c['refused'];
                    $rows[$id]['dosesMissed'] += (int) $c['missed'];
                } else {
                    $rows[$id][$key] += (int) $c['n'];
                }
            }
        };
        $count = function (string $table, string $who, string $when, string $extra = '', array $extraParams = []) use ($start, $end, $userId) {
            $params = [...$extraParams, $start, $end];
            return Db::query(
                "SELECT t.{$who} AS userId, u.full_name AS fullName, u.role, COUNT(*) AS n
                   FROM {$table} t JOIN users u ON u.id = t.{$who}
                  WHERE {$extra} t.{$when} >= ? AND t.{$when} < ?" . self::by("t.{$who}", $userId, $params) . "
                  GROUP BY t.{$who}, u.full_name, u.role", $params);
        };
        $params = [$start, $end];
        $add(Db::query(
            "SELECT d.recorded_by AS userId, u.full_name AS fullName, u.role,
                    SUM(d.status = 'given') AS given, SUM(d.status = 'refused') AS refused, SUM(d.status = 'missed') AS missed
               FROM medication_administrations d JOIN users u ON u.id = d.recorded_by
              WHERE d.recorded_at >= ? AND d.recorded_at < ?" . self::by('d.recorded_by', $userId, $params) . '
              GROUP BY d.recorded_by, u.full_name, u.role', $params), 'doses');
        $add($count('vital_signs', 'recorded_by', 'created_at'), 'vitals');
        $add($count('care_notes', 'author_id', 'created_at'), 'notes');
        $add($count('family_calls', 'called_by', 'called_at'), 'calls');
        $add($count('audit_logs', 'actor_user_id', 'created_at', "t.action = 'photo_update.create' AND"), 'photos');
        $add($count('audit_logs', 'actor_user_id', 'created_at', 't.action IN (?) AND', [self::CHANGE_ACTIONS]), 'changes');
        $rows = array_values($rows);
        usort($rows, fn ($a, $b) => strcmp($a['fullName'], $b['fullName']));
        return $rows;
    }

    // ---------- What is still missing on one day ----------

    /**
     * Doses due on $day that nobody has recorded (for today: only those whose time has passed),
     * and residents with no vital signs that day. For a nurse or head nurse: their own residents.
     */
    private static function gaps(string $day, string $today, ?array $person): array
    {
        $nurseId = $person && in_array($person['role'], Permissions::NURSE_ROLES, true) ? (int) $person['id'] : null;
        $now = (new \DateTimeImmutable('now', new \DateTimeZone(\App\Config::get('center_tz'))))->format('H:i');
        $doses = [];
        foreach (Doses::checklist($day, null, $nurseId)['doses'] as $d) {
            if ($d['record'] !== null) continue;
            if ($day === $today && $d['time'] > $now) continue;
            $doses[] = Util::pick($d, ['medicationId', 'name', 'dosage', 'time', 'residentId', 'residentName', 'bedCode', 'primaryNurseId']);
        }
        $params = [$day, $day];
        $nurseSql = '';
        if ($nurseId) { $nurseSql = ' AND r.primary_nurse_id = ?'; $params[] = $nurseId; }
        $noVitals = Db::query(
            "SELECT r.id AS residentId, r.full_name AS residentName, b.code AS bedCode, r.primary_nurse_id AS primaryNurseId, n.full_name AS primaryNurseName
               FROM residents r
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id LEFT JOIN beds b ON b.id = ba.bed_id
               LEFT JOIN users n ON n.id = r.primary_nurse_id
              WHERE r.status = 'active'
                AND NOT EXISTS (SELECT 1 FROM vital_signs v WHERE v.resident_id = r.id AND v.measured_at >= ? AND v.measured_at < ? + INTERVAL 1 DAY)
                {$nurseSql}
              ORDER BY b.code IS NULL, b.code, r.full_name", $params);
        $nurseNames = [];
        foreach ($noVitals as $r) if ($r['primaryNurseId']) $nurseNames[$r['primaryNurseId']] = $r['primaryNurseName'];
        $missingIds = array_diff(array_unique(array_filter(array_column($doses, 'primaryNurseId'))), array_keys($nurseNames));
        if ($missingIds) foreach (Db::query('SELECT id, full_name FROM users WHERE id IN (?)', [array_values($missingIds)]) as $u) $nurseNames[$u['id']] = $u['full_name'];
        foreach ($doses as &$d) $d['primaryNurseName'] = $d['primaryNurseId'] ? ($nurseNames[$d['primaryNurseId']] ?? null) : null;
        return ['date' => $day, 'onlyResidentsOf' => $nurseId ? $person['fullName'] : null, 'doses' => $doses, 'noVitals' => $noVitals];
    }
}
