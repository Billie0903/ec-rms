<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\AssignmentModel;
use App\Models\ResidentModel;
use App\Models\RoomModel;

/** Primary nurse per resident (the Head nurse's assignment screen). */
final class Assignments
{
    /** Nurses with their load, and living residents grouped by room. */
    public static function overview(): array
    {
        $residents = AssignmentModel::listLivingResidents();
        $rooms = [];
        foreach ($residents as $r) {
            $key = $r['roomId'] ?? 'none';
            if (!isset($rooms[$key])) {
                $rooms[$key] = ['key' => $key, 'roomId' => $r['roomId'], 'roomCode' => $r['roomCode'], 'roomType' => $r['roomType'],
                    'floor' => $r['floor'], 'zone' => $r['zone'], 'residents' => []];
            }
            $rooms[$key]['residents'][] = ['id' => $r['id'], 'fullName' => $r['fullName'], 'gender' => $r['gender'], 'status' => $r['status'],
                'mobilityLevel' => $r['mobilityLevel'], 'fallRisk' => $r['fallRisk'], 'bedCode' => $r['bedCode'], 'primaryNurseId' => $r['primaryNurseId']];
        }
        return [
            'target' => RoomModel::getSettings()['nurseTarget'],
            'nurses' => AssignmentModel::listNurses(),
            'unassignedCount' => count(array_filter($residents, fn ($r) => !$r['primaryNurseId'])),
            'rooms' => array_values($rooms),
        ];
    }

    /** Names only, for the nurse filter on the resident list. */
    public static function nurseOptions(): array
    {
        return array_map(fn ($n) => ['id' => $n['id'], 'fullName' => $n['fullName'], 'role' => $n['role']], AssignmentModel::listNurses());
    }

    /**
     * Give residents a primary nurse (or none). Going over the target (8) is allowed,
     * but only after the Head nurse confirms the warning.
     */
    private static function assign(array $residentIds, ?int $nurseId, bool $acknowledgeOverTarget, array $settings): ?array
    {
        if ($nurseId === null) {
            AssignmentModel::setPrimaryNurse($residentIds, null);
            return null;
        }
        $nurse = AssignmentModel::findNurse($nurseId) ?? throw ApiError::badRequest('Choose an active nurse.', [['field' => 'nurseId', 'message' => 'Choose an active nurse.']]);
        $after = AssignmentModel::countForNurse($nurseId) + count($residentIds);
        if ($after > $settings['nurseTarget'] && !$acknowledgeOverTarget) {
            throw new ApiError(409, 'OVER_TARGET', "{$nurse['fullName']} would have {$after} residents, over the target of {$settings['nurseTarget']}.",
                ['nurse' => $nurse['fullName'], 'count' => $after, 'target' => $settings['nurseTarget']]);
        }
        AssignmentModel::setPrimaryNurse($residentIds, $nurseId);
        return ['nurse' => $nurse, 'overTarget' => $after > $settings['nurseTarget']];
    }

    public static function assignResident(int $residentId, array $d, array $actor, string $ip): ?array
    {
        return Db::transaction(function () use ($residentId, $d, $actor, $ip) {
            if (!Db::one('SELECT id FROM residents WHERE id = ? FOR UPDATE', [$residentId])) throw ApiError::notFound('Resident not found.');
            $resident = ResidentModel::findById($residentId);
            if (!in_array($resident['status'], ['active', 'hospital'], true)) {
                throw new ApiError(409, 'RESIDENT_NOT_LIVING_HERE', 'Only residents living at the center can have a primary nurse.');
            }
            $nurseId = $d['nurseId'];
            if ($resident['primaryNurseId'] === $nurseId) return $resident;

            $result = self::assign([$residentId], $nurseId, $d['acknowledgeOverTarget'], RoomModel::getSettings());
            Audit::record((int) $actor['id'], 'resident.primary_nurse', 'resident', $residentId,
                ['nurse' => $resident['primaryNurseName'] ?? null], ['nurse' => $result['nurse']['fullName'] ?? null, 'overTarget' => $result['overTarget'] ?? false], $ip);
            return ResidentModel::findById($residentId);
        });
    }

    public static function assignRoom(int $roomId, array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($roomId, $d, $actor, $ip) {
            $room = RoomModel::findRoom($roomId) ?? throw ApiError::notFound('Room not found.');
            // Only residents who don't already have this nurse count towards the new load.
            $ids = array_map(fn ($r) => $r['id'], array_values(array_filter(AssignmentModel::livingResidentsInRoom($roomId), fn ($r) => $r['primaryNurseId'] !== $d['nurseId'])));
            if (!$ids) return ['changed' => 0];
            $result = self::assign($ids, $d['nurseId'], $d['acknowledgeOverTarget'], RoomModel::getSettings());
            Audit::record((int) $actor['id'], 'room.primary_nurse', 'room', $roomId,
                after: ['room' => $room['code'], 'nurse' => $result['nurse']['fullName'] ?? null, 'residents' => count($ids), 'overTarget' => $result['overTarget'] ?? false], ip: $ip);
            return ['changed' => count($ids)];
        });
    }

    /** Give several chosen residents the same nurse (or none); those who already have that nurse or left are skipped. */
    public static function assignMany(array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($d, $actor, $ip) {
            $ids = array_map(fn ($r) => $r['id'], array_values(array_filter(AssignmentModel::livingResidentsByIds($d['residentIds']), fn ($r) => $r['primaryNurseId'] !== $d['nurseId'])));
            if (!$ids) return ['changed' => 0];
            $result = self::assign($ids, $d['nurseId'], $d['acknowledgeOverTarget'], RoomModel::getSettings());
            Audit::record((int) $actor['id'], 'residents.primary_nurse', 'resident', null,
                after: ['residentIds' => $ids, 'nurse' => $result['nurse']['fullName'] ?? null, 'overTarget' => $result['overTarget'] ?? false], ip: $ip);
            return ['changed' => count($ids)];
        });
    }
}
