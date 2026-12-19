<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;
use App\Permissions;
use App\Util;

/** Primary nurse per resident. */
final class AssignmentModel
{
    private const LIVING = "('active', 'hospital')";

    /** Active staff who can be a primary nurse, with how many living residents each has. */
    public static function listNurses(): array
    {
        return Db::query(
            'SELECT u.id, u.full_name AS fullName, u.role, ' . Util::userPhotoUrlSql('u') . ' AS photoUrl,
                    COUNT(r.id) AS residentCount
               FROM users u
               LEFT JOIN residents r ON r.primary_nurse_id = u.id AND r.status IN ' . self::LIVING . "
              WHERE u.role IN (?) AND u.status = 'active'
              GROUP BY u.id
              ORDER BY FIELD(u.role, 'nurse', 'head_nurse'), u.full_name",
            [Permissions::NURSE_ROLES]);
    }

    public static function findNurse(int $id): ?array
    {
        return Db::one("SELECT id, full_name AS fullName, role FROM users WHERE id = ? AND role IN (?) AND status = 'active'", [$id, Permissions::NURSE_ROLES]);
    }

    public static function countForNurse(int $nurseId): int
    {
        return (int) Db::value('SELECT COUNT(*) FROM residents WHERE primary_nurse_id = ? AND status IN ' . self::LIVING, [$nurseId]);
    }

    /** Living residents with their bed and primary nurse, ordered by room then bed. */
    public static function listLivingResidents(): array
    {
        return Db::query(
            'SELECT r.id, r.full_name AS fullName, r.gender, r.status, r.mobility_level AS mobilityLevel, r.fall_risk AS fallRisk,
                    r.primary_nurse_id AS primaryNurseId,
                    rm.id AS roomId, rm.code AS roomCode, rm.room_type AS roomType, rm.floor, rm.zone, b.code AS bedCode
               FROM residents r
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id
               LEFT JOIN beds b ON b.id = ba.bed_id
               LEFT JOIN rooms rm ON rm.id = b.room_id
              WHERE r.status IN ' . self::LIVING . '
              ORDER BY rm.id IS NULL, rm.zone IS NULL, rm.zone, rm.floor IS NULL, rm.floor, rm.code, b.position, r.full_name');
    }

    public static function livingResidentsInRoom(int $roomId): array
    {
        return Db::query(
            'SELECT r.id, r.primary_nurse_id AS primaryNurseId
               FROM residents r
               JOIN bed_assignments ba ON ba.current_resident = r.id
               JOIN beds b ON b.id = ba.bed_id
              WHERE b.room_id = ? AND r.status IN ' . self::LIVING . '
              FOR UPDATE',
            [$roomId]);
    }

    /** Living residents among the given ids, locked for the bulk assignment. */
    public static function livingResidentsByIds(array $ids): array
    {
        return Db::query('SELECT id, primary_nurse_id AS primaryNurseId FROM residents WHERE id IN (?) AND status IN ' . self::LIVING . ' FOR UPDATE', [$ids]);
    }

    public static function setPrimaryNurse(array $residentIds, ?int $nurseId): void
    {
        if (!$residentIds) return;
        Db::exec('UPDATE residents SET primary_nurse_id = ? WHERE id IN (?)', [$nurseId, $residentIds]);
    }
}
