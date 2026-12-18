<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Models\CareModel;
use App\Models\HealthModel;

/** Allergies, conditions, medications, vital signs, care notes and schedules. Audit entries hold ids only. */
final class Care
{
    private static function log(array $actor, string $action, string $type, int $id, string $ip): void
    {
        Audit::record((int) $actor['id'], $action, $type, $id, ip: $ip);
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
        self::log($actor, 'allergy.create', 'allergy', $id, $ip);
        return HealthModel::findAllergy($id);
    }

    public static function updateAllergy(int $id, array $d, array $actor, string $ip): ?array
    {
        self::owned(HealthModel::findAllergy($id));
        HealthModel::updateAllergy($id, $d);
        self::log($actor, 'allergy.update', 'allergy', $id, $ip);
        return HealthModel::findAllergy($id);
    }

    public static function deleteAllergy(int $id, array $actor, string $ip): void
    {
        self::owned(HealthModel::findAllergy($id));
        HealthModel::deleteAllergy($id);
        self::log($actor, 'allergy.delete', 'allergy', $id, $ip);
    }

    public static function createCondition(int $rid, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($rid);
        $id = HealthModel::createCondition($rid, $d);
        self::log($actor, 'condition.create', 'condition', $id, $ip);
        return HealthModel::findCondition($id);
    }

    public static function updateCondition(int $id, array $d, array $actor, string $ip): ?array
    {
        self::owned(HealthModel::findCondition($id));
        HealthModel::updateCondition($id, $d);
        self::log($actor, 'condition.update', 'condition', $id, $ip);
        return HealthModel::findCondition($id);
    }

    public static function deleteCondition(int $id, array $actor, string $ip): void
    {
        self::owned(HealthModel::findCondition($id));
        HealthModel::deleteCondition($id);
        self::log($actor, 'condition.delete', 'condition', $id, $ip);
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
        $id = CareModel::createMedication($rid, $d);
        self::log($actor, 'medication.create', 'medication', $id, $ip);
        return CareModel::findMedication($id);
    }

    public static function updateMedication(int $id, array $d, array $actor, string $ip): ?array
    {
        self::owned(CareModel::findMedication($id));
        CareModel::updateMedication($id, $d);
        self::log($actor, 'medication.update', 'medication', $id, $ip);
        return CareModel::findMedication($id);
    }

    public static function stopMedication(int $id, array $actor, string $ip): ?array
    {
        $med = self::owned(CareModel::findMedication($id));
        if (!$med['active']) throw ApiError::conflict('This medication is already stopped.');
        CareModel::stopMedication($id);
        self::log($actor, 'medication.stop', 'medication', $id, $ip);
        return CareModel::findMedication($id);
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
        self::log($actor, 'vitals.create', 'vital_signs', $id, $ip);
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
        self::log($actor, 'care_note.create', 'care_note', $id, $ip);
        return CareModel::findCareNote($id);
    }

    public static function updateCareNote(int $id, array $d, array $actor, string $ip): ?array
    {
        $note = self::owned(CareModel::findCareNote($id));
        if ($actor['role'] !== 'admin' && (int) $note['authorId'] !== (int) $actor['id']) throw ApiError::forbidden('Only the author or an Admin can edit this note.');
        CareModel::updateCareNote($id, $d);
        self::log($actor, 'care_note.update', 'care_note', $id, $ip);
        return CareModel::findCareNote($id);
    }

    public static function deleteCareNote(int $id, array $actor, string $ip): void
    {
        self::owned(CareModel::findCareNote($id));
        CareModel::deleteCareNote($id);
        self::log($actor, 'care_note.delete', 'care_note', $id, $ip);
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
        self::log($actor, 'schedule.create', 'schedule', $id, $ip);
        return CareModel::findSchedule($id);
    }

    public static function updateSchedule(int $id, array $d, array $actor, string $ip): ?array
    {
        self::owned(CareModel::findSchedule($id));
        CareModel::updateSchedule($id, $d);
        self::log($actor, 'schedule.update', 'schedule', $id, $ip);
        return CareModel::findSchedule($id);
    }

    public static function deleteSchedule(int $id, array $actor, string $ip): void
    {
        self::owned(CareModel::findSchedule($id));
        CareModel::deleteSchedule($id);
        self::log($actor, 'schedule.delete', 'schedule', $id, $ip);
    }
}
