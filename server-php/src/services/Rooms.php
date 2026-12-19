<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\ResidentModel;
use App\Models\RoomModel;

/** The room map, room setup and placing residents in beds. */
final class Rooms
{
    // Stable codes the app turns into Vietnamese messages (client/src/utils/messages.js).
    private static function conflict(string $code, string $message, ?array $details = null): ApiError
    {
        return new ApiError(409, $code, $message, $details);
    }

    private static function occupiedError(array $beds, string $message): ApiError
    {
        return self::conflict('BED_OCCUPIED', $message, ['residents' => array_map(
            fn ($b) => ['id' => $b['residentId'], 'fullName' => $b['residentName'], 'bedCode' => $b['code']], $beds)]);
    }

    /** The room map: every room with its beds and who is in them, plus totals. */
    public static function overview(): array
    {
        $rooms = RoomModel::listRooms();
        $beds = [];
        foreach ($rooms as $r) if ($r['status'] === 'open') array_push($beds, ...$r['beds']);
        $count = fn (callable $f) => count(array_filter($beds, $f));
        return [
            'rooms' => $rooms,
            'settings' => RoomModel::getSettings(),
            'totals' => [
                'rooms' => count(array_filter($rooms, fn ($r) => $r['status'] === 'open')),
                'beds' => $count(fn ($b) => $b['status'] === 'in_service'),
                'occupied' => $count(fn ($b) => $b['occupant'] !== null),
                'free' => $count(fn ($b) => $b['status'] === 'in_service' && $b['occupant'] === null),
                'outOfService' => $count(fn ($b) => $b['status'] === 'out_of_service'),
            ],
        ];
    }

    private static function duplicateCode(\Closure $fn): mixed
    {
        try {
            return $fn();
        } catch (\PDOException $e) {
            if (($e->errorInfo[1] ?? null) === 1062) {
                throw ApiError::badRequest('A room with this code already exists.', [['field' => 'code', 'message' => 'A room with this code already exists.']]);
            }
            throw $e;
        }
    }

    public static function createRoom(array $d, array $actor, string $ip): ?array
    {
        $bedCount = $d['bedCount'];
        unset($d['bedCount']);
        return Db::transaction(function () use ($d, $bedCount, $actor, $ip) {
            $settings = RoomModel::getSettings();
            if (RoomModel::countOpenRooms() >= $settings['maxRooms']) {
                throw self::conflict('ROOM_LIMIT', "The center is limited to {$settings['maxRooms']} rooms. Raise the limit in settings first.", ['maxRooms' => $settings['maxRooms']]);
            }
            $id = self::duplicateCode(fn () => RoomModel::createRoom($d));
            for ($p = 1; $p <= $bedCount; $p++) RoomModel::insertBed($id, $p, "{$d['code']}-{$p}");
            Audit::record((int) $actor['id'], 'room.create', 'room', $id, after: [...$d, 'bedCount' => $bedCount], ip: $ip);
            return RoomModel::findRoomWithBeds($id);
        });
    }

    public static function updateRoom(int $id, array $d, array $actor, string $ip): ?array
    {
        $bedCount = $d['bedCount'] ?? null;
        unset($d['bedCount']);
        return Db::transaction(function () use ($id, $d, $bedCount, $actor, $ip) {
            $room = RoomModel::findRoom($id, true) ?? throw ApiError::notFound('Room not found.');
            $beds = RoomModel::bedsOfRoom($id, true);
            $occupied = array_values(array_filter($beds, fn ($b) => $b['residentId']));
            $status = $d['status'] ?? null;

            if ($status === 'closed' && $room['status'] !== 'closed' && $occupied) {
                throw self::occupiedError($occupied, 'Move the residents out of this room before closing it.');
            }
            if ($status === 'open' && $room['status'] === 'closed') {
                $settings = RoomModel::getSettings();
                if (RoomModel::countOpenRooms() >= $settings['maxRooms']) {
                    throw self::conflict('ROOM_LIMIT', "The center is limited to {$settings['maxRooms']} rooms.", ['maxRooms' => $settings['maxRooms']]);
                }
            }

            self::duplicateCode(fn () => RoomModel::updateRoom($id, $d));
            if (!empty($d['code']) && $d['code'] !== $room['code']) RoomModel::renameBeds($id, $d['code']);
            if ($bedCount !== null) self::resizeRoom($id, $d['code'] ?? $room['code'], $beds, $bedCount);

            $before = [...$room, 'bedCount' => count(array_filter($beds, fn ($b) => $b['status'] !== 'removed'))];
            $after = $d;
            if ($bedCount !== null) $after['bedCount'] = $bedCount;
            Audit::record((int) $actor['id'], 'room.update', 'room', $id, $before, $after, $ip);
            return RoomModel::findRoomWithBeds($id);
        });
    }

    /** Grow by bringing back removed beds (then adding new ones); shrink by removing the last beds, never an occupied one. */
    private static function resizeRoom(int $roomId, string $roomCode, array $beds, int $bedCount): void
    {
        $byPosition = [];
        foreach ($beds as $b) $byPosition[(int) $b['position']] = $b;
        $surplus = array_values(array_filter($beds, fn ($b) => $b['position'] > $bedCount && $b['status'] !== 'removed'));
        $blocked = array_values(array_filter($surplus, fn ($b) => $b['residentId']));
        if ($blocked) throw self::occupiedError($blocked, "Move these residents before reducing the room to {$bedCount} beds.");
        foreach ($surplus as $bed) RoomModel::setBedStatus((int) $bed['id'], 'removed');
        for ($p = 1; $p <= $bedCount; $p++) {
            $bed = $byPosition[$p] ?? null;
            if (!$bed) RoomModel::insertBed($roomId, $p, "{$roomCode}-{$p}");
            elseif ($bed['status'] === 'removed') RoomModel::setBedStatus((int) $bed['id'], 'in_service');
        }
    }

    public static function updateBed(int $id, array $d, array $actor, string $ip): ?array
    {
        return Db::transaction(function () use ($id, $d, $actor, $ip) {
            $bed = RoomModel::findBed($id, true);
            if (!$bed || $bed['status'] === 'removed') throw ApiError::notFound('Bed not found.');
            if (($d['status'] ?? null) === 'out_of_service' && $bed['occupantId']) {
                $occupant = array_values(array_filter(RoomModel::bedsOfRoom((int) $bed['roomId']), fn ($b) => (int) $b['id'] === $id));
                throw self::occupiedError($occupant, 'Move the resident out of this bed before taking it out of service.');
            }
            RoomModel::updateBed($id, $d);
            Audit::record((int) $actor['id'], 'bed.update', 'bed', $id, ['status' => $bed['status']], $d, $ip);
            return RoomModel::findRoomWithBeds((int) $bed['roomId']);
        });
    }

    public static function saveSettings(array $values, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($values, $actor, $ip) {
            $before = RoomModel::getSettings();
            if (isset($values['maxRooms'])) {
                $open = RoomModel::countOpenRooms();
                if ($values['maxRooms'] < $open) {
                    throw ApiError::badRequest('The limit cannot be lower than the rooms already open.', [['field' => 'maxRooms', 'message' => "There are already {$open} open rooms."]]);
                }
            }
            if (isset($values['licensedCapacity'])) {
                $living = RoomModel::countCurrentPlacements();
                if ($values['licensedCapacity'] < $living) {
                    throw ApiError::badRequest('The capacity cannot be lower than the residents placed now.', [['field' => 'licensedCapacity', 'message' => "{$living} residents have a bed now."]]);
                }
            }
            RoomModel::saveSettings($values, (int) $actor['id']);
            Audit::record((int) $actor['id'], 'settings.update', 'settings', null, $before, $values, $ip);
            return RoomModel::getSettings();
        });
    }

    // ---------- Placing residents ----------

    /**
     * Put a resident in a bed, or move them to another one. Families choose in person;
     * Office, the Head nurse or an Admin records it here. A room shared with another
     * gender needs `acknowledgeGenderMix` (a warning, not a block) and is recorded.
     */
    public static function place(int $residentId, array $d, array $actor, string $ip): ?array
    {
        try {
            return Db::transaction(function () use ($residentId, $d, $actor, $ip) {
                // Lock the resident row so two placements of the same person queue up.
                if (!Db::one('SELECT id FROM residents WHERE id = ? FOR UPDATE', [$residentId])) throw ApiError::notFound('Resident not found.');
                $resident = ResidentModel::findById($residentId);
                if (!in_array($resident['status'], ['active', 'hospital'], true)) {
                    throw self::conflict('RESIDENT_NOT_LIVING_HERE', 'Only residents living at the center (or in hospital) can have a bed.');
                }
                $bedId = (int) $d['bedId'];
                $bed = RoomModel::findBed($bedId, true);
                if (!$bed || $bed['status'] === 'removed') throw ApiError::notFound('Bed not found.');
                if ($bed['status'] !== 'in_service' || $bed['roomStatus'] !== 'open') throw self::conflict('BED_UNAVAILABLE', 'This bed is out of service.');
                if ($bed['occupantId'] !== null && (int) $bed['occupantId'] === $residentId) throw self::conflict('ALREADY_IN_BED', 'The resident is already in this bed.');
                if ($bed['occupantId']) throw self::conflict('BED_TAKEN', 'This bed was just taken. Please choose another bed.');

                $current = RoomModel::currentPlacement($residentId);
                if (!$current) {
                    $settings = RoomModel::getSettings();
                    if (RoomModel::countCurrentPlacements() >= $settings['licensedCapacity']) {
                        throw self::conflict('CAPACITY_FULL', "The center is at its licensed capacity of {$settings['licensedCapacity']} residents.", ['licensedCapacity' => $settings['licensedCapacity']]);
                    }
                }

                $others = array_values(array_filter(RoomModel::roommates((int) $bed['roomId'], $residentId), fn ($r) => $r['gender'] !== $resident['gender']));
                if ($others && empty($d['acknowledgeGenderMix'])) {
                    throw self::conflict('GENDER_MIX', 'Residents of another gender live in this room. Confirm to place anyway.', ['roommates' => $others]);
                }

                if ($current) RoomModel::endPlacement((int) $current['id'], 'moved', (int) $actor['id']);
                RoomModel::startPlacement($residentId, $bedId, $d['note'] ?? null, (bool) $others, (int) $actor['id']);
                Audit::record((int) $actor['id'], $current ? 'resident.transfer' : 'resident.placement', 'resident', $residentId,
                    $current ? ['bed' => $current['bedCode']] : null, ['bed' => $bed['code'], 'genderWarning' => (bool) $others], $ip);
                return ResidentModel::findById($residentId);
            });
        } catch (\PDOException $e) {
            // Two people picked the same free bed at once: the unique key lets only one win.
            if (($e->errorInfo[1] ?? null) === 1062) throw self::conflict('BED_TAKEN', 'This bed was just taken. Please choose another bed.');
            throw $e;
        }
    }

    /** Free the bed and the primary nurse when a resident leaves for good (discharged, deceased or archived). */
    public static function endForLeaving(int $residentId, string $reason, array $actor): ?string
    {
        Db::exec('UPDATE residents SET primary_nurse_id = NULL WHERE id = ?', [$residentId]);
        $current = RoomModel::currentPlacement($residentId);
        if (!$current) return null;
        RoomModel::endPlacement((int) $current['id'], $reason, (int) $actor['id']);
        return $current['bedCode'];
    }

    public static function history(int $residentId): array
    {
        Residents::assertExists($residentId);
        return RoomModel::placementHistory($residentId);
    }
}
