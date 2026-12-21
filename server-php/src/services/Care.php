<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Models\CareModel;
use App\Models\HealthModel;

/**
 * Allergies, conditions, medications, vital signs, care notes and schedules.
 * New records: the audit entry holds ids only (the record itself says the rest).
 * Changes and deletions: the entry keeps the record before (and after), so the
 * care log can show what was changed and what a deleted note said.
 */
final class Care
{
    private static function log(array $actor, string $action, string $type, int $id, string $ip, ?int $residentId = null): void
    {
        Audit::record((int) $actor['id'], $action, $type, $id, after: $residentId ? ['residentId' => $residentId] : null, ip: $ip);
    }

    /** Record fields worth keeping in the history (no ids of other tables, names or timestamps). */
    private static function snapshot(?array $row): ?array
    {
        if ($row === null) return null;
        $out = [];
        foreach ($row as $k => $v) {
            if ($k === 'residentId' || !preg_match('/^(id|.*Id|.*Name|.*PhotoUrl|createdAt|updatedAt)$/', $k)) $out[$k] = $v;
        }
        return $out;
    }

    private static function change(array $actor, string $action, string $type, int $id, ?array $before, ?array $after, string $ip): void
    {
        Audit::record((int) $actor['id'], $action, $type, $id, self::snapshot($before), self::snapshot($after), $ip);
    }

    /** Load a child record and check its resident can still be edited. */
    private static function owned(?array $row): array
    {
        if (!$row) throw ApiError::notFound();
        Residents::assertEditable((int) $row['residentId']);
        return $row;
    }

    // ---------- Allergies and conditions ----------
    public static function listAllergies(int $rid): array { Residents::assertExists($rid); return HealthModel::listAllergies($rid); }
    public static function listConditions(int $rid): array { Residents::assertExists($rid); return HealthModel::listConditions($rid); }

    public static function createAllergy(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        $id = HealthModel::createAllergy($rid, $d);
        self::log($actor, 'allergy.create', 'allergy', $id, $ip, $rid);
        return HealthModel::findAllergy($id);
    }

    public static function updateAllergy(int $id, array $d, array $actor, string $ip): ?array
    {
        $before = self::owned(HealthModel::findAllergy($id));
        HealthModel::updateAllergy($id, $d);
        $after = HealthModel::findAllergy($id);
        self::change($actor, 'allergy.update', 'allergy', $id, $before, $after, $ip);
        return $after;
    }

    public static function deleteAllergy(int $id, array $actor, string $ip): void
    {
        $before = self::owned(HealthModel::findAllergy($id));
        HealthModel::deleteAllergy($id);
        self::change($actor, 'allergy.delete', 'allergy', $id, $before, null, $ip);
    }

    public static function createCondition(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        $id = HealthModel::createCondition($rid, $d);
        self::log($actor, 'condition.create', 'condition', $id, $ip, $rid);
        return HealthModel::findCondition($id);
    }

    public static function updateCondition(int $id, array $d, array $actor, string $ip): ?array
    {
        $before = self::owned(HealthModel::findCondition($id));
        HealthModel::updateCondition($id, $d);
        $after = HealthModel::findCondition($id);
        self::change($actor, 'condition.update', 'condition', $id, $before, $after, $ip);
        return $after;
    }

    public static function deleteCondition(int $id, array $actor, string $ip): void
    {
        $before = self::owned(HealthModel::findCondition($id));
        HealthModel::deleteCondition($id);
        self::change($actor, 'condition.delete', 'condition', $id, $before, null, $ip);
    }

    // ---------- Medications ----------
    public static function listMedications(int $rid, array $q): array
    {
        Residents::assertExists($rid);
        return CareModel::listMedications($rid, ($q['includeStopped'] ?? 'false') === 'true');
    }

    public static function createMedication(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        if (!empty($d['itemId'])) self::assertMedicineItem((int) $d['itemId']);
        $id = CareModel::createMedication($rid, $d);
        self::log($actor, 'medication.create', 'medication', $id, $ip, $rid);
        if (!empty($d['itemId'])) Stock::checkResident((int) $d['itemId'], $rid, (int) $actor['id']);
        return CareModel::findMedication($id);
    }

    public static function updateMedication(int $id, array $d, array $actor, string $ip): ?array
    {
        $before = self::owned(CareModel::findMedication($id));
        if (!empty($d['itemId'])) self::assertMedicineItem((int) $d['itemId']);
        CareModel::updateMedication($id, $d);
        $after = CareModel::findMedication($id);
        self::change($actor, 'medication.update', 'medication', $id, $before, $after, $ip);
        // Times or the dose amount may have changed how long the stock lasts.
        foreach (array_unique(array_filter([$before['itemId'], $after['itemId']])) as $item) Stock::checkResident((int) $item, (int) $after['residentId'], (int) $actor['id']);
        return $after;
    }

    private static function assertMedicineItem(int $itemId): void
    {
        $item = Stock::findItem($itemId);
        if (!$item || !$item['active']) throw ApiError::badRequest('Choose an item from the stock list.', [['field' => 'itemId', 'message' => 'Choose an item from the stock list.']]);
    }

    public static function stopMedication(int $id, array $actor, string $ip): ?array
    {
        $med = self::owned(CareModel::findMedication($id));
        if (!$med['active']) throw ApiError::conflict('This medication is already stopped.');
        CareModel::stopMedication($id);
        $after = CareModel::findMedication($id);
        self::change($actor, 'medication.stop', 'medication', $id, $med, $after, $ip);
        if ($med['itemId']) Stock::checkResident((int) $med['itemId'], (int) $med['residentId'], (int) $actor['id']);
        return $after;
    }

    // ---------- Vital signs ----------
    public static function listVitals(int $rid, array $q): array
    {
        Residents::assertExists($rid);
        return CareModel::listVitals($rid, (int) $q['days']);
    }

    public static function createVitals(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        $id = CareModel::createVitals($rid, $d, (int) $actor['id']);
        self::log($actor, 'vitals.create', 'vital_signs', $id, $ip, $rid);
        return CareModel::findVitals($id);
    }

    // ---------- Care notes ----------
    public static function listCareNotes(int $rid, array $q): array
    {
        Residents::assertExists($rid);
        return CareModel::listCareNotes($rid, $q['category'] ?? null);
    }

    public static function createCareNote(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        $id = CareModel::createCareNote($rid, $d, (int) $actor['id']);
        self::log($actor, 'care_note.create', 'care_note', $id, $ip, $rid);
        return CareModel::findCareNote($id);
    }

    public static function updateCareNote(int $id, array $d, array $actor, string $ip): ?array
    {
        $note = self::owned(CareModel::findCareNote($id));
        if ($actor['role'] !== 'admin' && (int) $note['authorId'] !== (int) $actor['id']) throw ApiError::forbidden('Only the author or an Admin can edit this note.');
        CareModel::updateCareNote($id, $d);
        $after = CareModel::findCareNote($id);
        self::change($actor, 'care_note.update', 'care_note', $id, $note, $after, $ip);
        return $after;
    }

    public static function deleteCareNote(int $id, array $actor, string $ip): void
    {
        $before = self::owned(CareModel::findCareNote($id));
        CareModel::deleteCareNote($id);
        self::change($actor, 'care_note.delete', 'care_note', $id, $before, null, $ip);
    }

    // ---------- Schedules ----------
    public static function listSchedules(int $rid, array $q): array
    {
        Residents::assertExists($rid);
        return CareModel::listSchedules($rid, $q['when']);
    }

    public static function createSchedule(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        $id = CareModel::createSchedule($rid, $d);
        self::log($actor, 'schedule.create', 'schedule', $id, $ip, $rid);
        return CareModel::findSchedule($id);
    }

    public static function updateSchedule(int $id, array $d, array $actor, string $ip): ?array
    {
        $before = self::owned(CareModel::findSchedule($id));
        CareModel::updateSchedule($id, $d);
        $after = CareModel::findSchedule($id);
        self::change($actor, 'schedule.update', 'schedule', $id, $before, $after, $ip);
        return $after;
    }

    public static function deleteSchedule(int $id, array $actor, string $ip): void
    {
        $before = self::owned(CareModel::findSchedule($id));
        CareModel::deleteSchedule($id);
        self::change($actor, 'schedule.delete', 'schedule', $id, $before, null, $ip);
    }
}
