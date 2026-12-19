<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Medicines due on a day and the doses recorded (medication_administrations). */
final class DoseModel
{
    private static function times(array $m): array
    {
        $m['timesOfDay'] = is_string($m['timesOfDay']) ? json_decode($m['timesOfDay'], true) : $m['timesOfDay'];
        return $m;
    }

    /** One row per medicine due on the date, for residents living at the center. */
    public static function medicinesDueOn(string $date, ?int $residentId = null, ?int $nurseId = null): array
    {
        $where = ["r.status = 'active'", 'm.start_date <= ?', '(m.end_date IS NULL OR m.end_date >= ?)', '(m.active = 1 OR m.end_date >= ?)'];
        $params = [$date, $date, $date];
        if ($residentId) { $where[] = 'r.id = ?'; $params[] = $residentId; }
        if ($nurseId) { $where[] = 'r.primary_nurse_id = ?'; $params[] = $nurseId; }
        $rows = Db::query(
            'SELECT m.id AS medicationId, m.name, m.dosage, m.route, m.times_of_day AS timesOfDay, m.instructions,
                    r.id AS residentId, r.full_name AS residentName, r.status AS residentStatus,
                    b.code AS bedCode, r.primary_nurse_id AS primaryNurseId
               FROM medications m
               JOIN residents r ON r.id = m.resident_id
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id
               LEFT JOIN beds b ON b.id = ba.bed_id
              WHERE ' . implode(' AND ', $where) . '
              ORDER BY b.code IS NULL, b.code, r.full_name, m.name',
            $params);
        return array_map([self::class, 'times'], $rows);
    }

    public static function recordedOn(string $date, array $medicationIds): array
    {
        if (!$medicationIds) return [];
        return Db::query(
            "SELECT d.id, d.medication_id AS medicationId, DATE_FORMAT(d.scheduled_for, '%H:%i') AS time, d.status, d.note,
                    d.recorded_at AS recordedAt, u.full_name AS recordedByName
               FROM medication_administrations d LEFT JOIN users u ON u.id = d.recorded_by
              WHERE d.scheduled_for >= ? AND d.scheduled_for < ? + INTERVAL 1 DAY AND d.medication_id IN (?)",
            [$date, $date, $medicationIds]);
    }

    public static function findMedicationForDose(int $id): ?array
    {
        $m = Db::one(
            'SELECT m.id, m.name, m.times_of_day AS timesOfDay, m.start_date AS startDate, m.end_date AS endDate, m.active,
                    r.id AS residentId, r.status AS residentStatus
               FROM medications m JOIN residents r ON r.id = m.resident_id WHERE m.id = ?',
            [$id]);
        return $m ? self::times($m) : null;
    }

    public static function findDose(int $medicationId, string $scheduledFor): ?array
    {
        return Db::one('SELECT id, status, note, recorded_by AS recordedBy FROM medication_administrations WHERE medication_id = ? AND scheduled_for = ? FOR UPDATE', [$medicationId, $scheduledFor]);
    }

    public static function upsertDose(int $medicationId, string $scheduledFor, string $status, ?string $note, int $recordedBy): void
    {
        Db::exec(
            'INSERT INTO medication_administrations (medication_id, scheduled_for, status, note, recorded_by) VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note), recorded_by = VALUES(recorded_by), recorded_at = NOW()',
            [$medicationId, $scheduledFor, $status, $note, $recordedBy]);
    }
}
