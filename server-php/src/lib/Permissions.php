<?php
declare(strict_types=1);

namespace App;

/**
 * Who may do what. Same table as server/src/config/permissions.js;
 * client/src/utils/permissions.js mirrors it to show or hide buttons.
 *
 *   admin       full control; the first Admin is the locked Owner (users.is_owner)
 *   office      admissions, profiles, relatives; no medical records
 *   head_nurse  runs daily care, assigns nurses, edits medicines and allergies
 *   pharmacist  edits medicines and allergies, records care like a nurse
 *   nurse       records vitals, notes, schedule, photos and doses
 *   relative    family portal only
 */
final class Permissions
{
    public const ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse', 'relative'];
    public const STAFF_ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse'];
    public const CLINICAL_ROLES = ['admin', 'head_nurse', 'pharmacist', 'nurse'];
    /** Who can be a resident's primary nurse: nurses and the head nurse. */
    public const NURSE_ROLES = ['head_nurse', 'nurse'];
    private const MEDICINE_EDITORS = ['admin', 'head_nurse', 'pharmacist'];

    public const TABLE = [
        'residents.read' => self::STAFF_ROLES,
        'residents.write' => ['admin', 'office', 'head_nurse'],
        'residents.archive' => ['admin'],
        'archive.request' => ['office', 'head_nurse', 'pharmacist', 'nurse'],
        'allergies.read' => self::STAFF_ROLES,
        'allergies.write' => self::MEDICINE_EDITORS,
        'conditions.read' => self::CLINICAL_ROLES,
        'conditions.write' => self::MEDICINE_EDITORS,
        'medications.read' => self::CLINICAL_ROLES,
        'medications.write' => self::MEDICINE_EDITORS,
        'doses.read' => self::CLINICAL_ROLES,
        'doses.record' => self::CLINICAL_ROLES,
        'care.read' => self::CLINICAL_ROLES,
        'care.write' => self::CLINICAL_ROLES,
        'care.delete' => ['admin'],
        'photos.read' => self::CLINICAL_ROLES,
        'photos.write' => self::CLINICAL_ROLES,
        'summaries.read' => self::CLINICAL_ROLES,
        'summaries.write' => self::CLINICAL_ROLES,
        'rooms.read' => self::STAFF_ROLES,
        'rooms.manage' => ['admin'],
        'placement.write' => ['admin', 'office', 'head_nurse'],
        'assignments.manage' => ['admin', 'head_nurse'],
        'relatives.read' => self::STAFF_ROLES,
        'relatives.write' => ['admin', 'office'],
        'calls.read' => self::STAFF_ROLES,
        'calls.log' => self::STAFF_ROLES,
        'family.notify' => ['admin', 'office', 'head_nurse'],
        'users.manage' => ['admin'],
        'audit.read' => ['admin'],
        // Work log ("Nhật ký công việc"): everyone's, or only your own.
        'carelog.read_all' => ['admin', 'head_nurse', 'pharmacist'],
        'carelog.read_own' => self::CLINICAL_ROLES,
        // Spreadsheets: export holds health data, import creates residents and medicines.
        'data.export' => ['admin', 'head_nurse'],
        'data.import' => ['admin', 'head_nurse'],
        'family.read' => ['relative'],
    ];

    public static function can(string $role, string $permission): bool
    {
        if (!isset(self::TABLE[$permission])) throw new \LogicException("Unknown permission: $permission");
        return in_array($role, self::TABLE[$permission], true);
    }
}
