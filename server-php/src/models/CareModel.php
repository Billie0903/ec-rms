<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;
use App\Util;

/** Medications, vital signs, care notes and schedules. */
final class CareModel
{
    // ---------- Medications ----------
    private const MED = "SELECT m.id, m.resident_id AS residentId, m.name, m.dosage, m.route, m.times_of_day AS timesOfDay, m.instructions,
                    m.start_date AS startDate, m.end_date AS endDate, m.prescribed_by AS prescribedBy, m.active,
                    m.item_id AS itemId, m.dose_qty AS doseQty, i.unit AS itemUnit,
                    IF(i.id IS NULL, NULL, CONCAT(i.name, IF(i.strength IS NULL, '', CONCAT(' ', i.strength)), ' (', i.unit, ')')) AS itemLabel
               FROM medications m LEFT JOIN stock_items i ON i.id = m.item_id";

    public static function med(?array $m): ?array
    {
        if (!$m) return null;
        $m['active'] = (bool) $m['active'];
        $m['doseQty'] = $m['doseQty'] === null ? null : (float) $m['doseQty'];
        $m['timesOfDay'] = is_string($m['timesOfDay']) ? json_decode($m['timesOfDay'], true) : $m['timesOfDay'];
        return $m;
    }

    public static function listMedications(int $residentId, bool $includeStopped): array
    {
        return array_map([self::class, 'med'], Db::query(self::MED . ' WHERE m.resident_id = ? ' . ($includeStopped ? '' : 'AND m.active = 1') . ' ORDER BY m.active DESC, m.name', [$residentId]));
    }

    public static function findMedication(int $id): ?array
    {
        return self::med(Db::one(self::MED . ' WHERE m.id = ?', [$id]));
    }

    public static function createMedication(int $residentId, array $m): int
    {
        return Db::insert('INSERT INTO medications (resident_id, name, dosage, route, times_of_day, instructions, start_date, end_date, prescribed_by, item_id, dose_qty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$residentId, $m['name'], $m['dosage'], $m['route'], json_encode($m['timesOfDay']), $m['instructions'] ?? null, $m['startDate'], $m['endDate'] ?? null, $m['prescribedBy'] ?? null,
             $m['itemId'] ?? null, ($m['itemId'] ?? null) ? ($m['doseQty'] ?? null) : null]);
    }

    public static function updateMedication(int $id, array $m): void
    {
        Db::exec('UPDATE medications SET name = ?, dosage = ?, route = ?, times_of_day = ?, instructions = ?, start_date = ?, end_date = ?, prescribed_by = ? WHERE id = ?',
            [$m['name'], $m['dosage'], $m['route'], json_encode($m['timesOfDay']), $m['instructions'] ?? null, $m['startDate'], $m['endDate'] ?? null, $m['prescribedBy'] ?? null, $id]);
        // The stock link changes only when the form sends it (the Node client and Excel import do not).
        if (array_key_exists('itemId', $m)) {
            Db::exec('UPDATE medications SET item_id = ?, dose_qty = ? WHERE id = ?', [$m['itemId'], $m['itemId'] ? ($m['doseQty'] ?? null) : null, $id]);
        }
    }

    public static function stopMedication(int $id): void
    {
        Db::exec('UPDATE medications SET active = 0, end_date = COALESCE(end_date, CURDATE()) WHERE id = ?', [$id]);
    }

    // ---------- Vital signs ----------
    private const VIT = 'SELECT v.id, v.resident_id AS residentId, v.measured_at AS measuredAt, v.bp_systolic AS bpSystolic, v.bp_diastolic AS bpDiastolic,
                    v.pulse, v.temperature_c AS temperatureC, v.spo2, v.weight_kg AS weightKg, v.blood_sugar_mmol AS bloodSugarMmol,
                    u.full_name AS recordedByName
               FROM vital_signs v LEFT JOIN users u ON u.id = v.recorded_by';

    public static function vitals(?array $v): ?array
    {
        if (!$v) return null;
        foreach (['temperatureC', 'weightKg', 'bloodSugarMmol'] as $k) $v[$k] = Util::num($v[$k]);
        return $v;
    }

    public static function listVitals(int $residentId, int $days): array
    {
        return array_map([self::class, 'vitals'], Db::query(self::VIT . ' WHERE v.resident_id = ? AND v.measured_at >= NOW() - INTERVAL ? DAY ORDER BY v.measured_at DESC', [$residentId, $days]));
    }

    public static function findVitals(int $id): ?array
    {
        return self::vitals(Db::one(self::VIT . ' WHERE v.id = ?', [$id]));
    }

    public static function createVitals(int $residentId, array $v, int $userId): int
    {
        return Db::insert('INSERT INTO vital_signs (resident_id, measured_at, bp_systolic, bp_diastolic, pulse, temperature_c, spo2, weight_kg, blood_sugar_mmol, recorded_by)
            VALUES (?, COALESCE(?, NOW()), ?, ?, ?, ?, ?, ?, ?, ?)',
            [$residentId, $v['measuredAt'] ?? null, $v['bpSystolic'] ?? null, $v['bpDiastolic'] ?? null, $v['pulse'] ?? null, $v['temperatureC'] ?? null,
                $v['spo2'] ?? null, $v['weightKg'] ?? null, $v['bloodSugarMmol'] ?? null, $userId]);
    }

    // ---------- Care notes ----------
    private const NOTE = 'SELECT n.id, n.resident_id AS residentId, n.category, n.note, n.visible_to_family AS visibleToFamily,
                     n.author_id AS authorId, u.full_name AS authorName, n.created_at AS createdAt, n.updated_at AS updatedAt
                FROM care_notes n LEFT JOIN users u ON u.id = n.author_id';

    private static function note(?array $n): ?array
    {
        if ($n) $n['visibleToFamily'] = (bool) $n['visibleToFamily'];
        return $n;
    }

    public static function listCareNotes(int $residentId, ?string $category): array
    {
        $params = [$residentId];
        $extra = '';
        if ($category) { $extra = 'AND n.category = ?'; $params[] = $category; }
        return array_map([self::class, 'note'], Db::query(self::NOTE . " WHERE n.resident_id = ? {$extra} ORDER BY n.created_at DESC LIMIT 200", $params));
    }

    public static function findCareNote(int $id): ?array
    {
        return self::note(Db::one(self::NOTE . ' WHERE n.id = ?', [$id]));
    }

    public static function createCareNote(int $residentId, array $n, int $userId): int
    {
        return Db::insert('INSERT INTO care_notes (resident_id, category, note, visible_to_family, author_id) VALUES (?, ?, ?, ?, ?)',
            [$residentId, $n['category'], $n['note'], $n['visibleToFamily'], $userId]);
    }

    public static function updateCareNote(int $id, array $n): void
    {
        Db::exec('UPDATE care_notes SET category = ?, note = ?, visible_to_family = ? WHERE id = ?', [$n['category'], $n['note'], $n['visibleToFamily'], $id]);
    }

    public static function deleteCareNote(int $id): void
    {
        Db::exec('DELETE FROM care_notes WHERE id = ?', [$id]);
    }

    // ---------- Schedules ----------
    private const SCH = 'SELECT id, resident_id AS residentId, title, type, start_at AS startAt, end_at AS endAt, location, notes FROM schedules';

    public static function listSchedules(int $residentId, string $when): array
    {
        return Db::query($when === 'past'
            ? self::SCH . ' WHERE resident_id = ? AND COALESCE(end_at, start_at) < NOW() ORDER BY start_at DESC LIMIT 100'
            : self::SCH . ' WHERE resident_id = ? AND COALESCE(end_at, start_at) >= NOW() ORDER BY start_at ASC LIMIT 100', [$residentId]);
    }

    public static function findSchedule(int $id): ?array
    {
        return Db::one(self::SCH . ' WHERE id = ?', [$id]);
    }

    public static function createSchedule(int $residentId, array $s): int
    {
        return Db::insert('INSERT INTO schedules (resident_id, title, type, start_at, end_at, location, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$residentId, $s['title'], $s['type'], $s['startAt'], $s['endAt'] ?? null, $s['location'] ?? null, $s['notes'] ?? null]);
    }

    public static function updateSchedule(int $id, array $s): void
    {
        Db::exec('UPDATE schedules SET title = ?, type = ?, start_at = ?, end_at = ?, location = ?, notes = ? WHERE id = ?',
            [$s['title'], $s['type'], $s['startAt'], $s['endAt'] ?? null, $s['location'] ?? null, $s['notes'] ?? null, $id]);
    }

    public static function deleteSchedule(int $id): void
    {
        Db::exec('DELETE FROM schedules WHERE id = ?', [$id]);
    }
}
