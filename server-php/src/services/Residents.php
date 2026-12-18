<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\DeletionRequestModel;
use App\Models\ResidentModel;

final class Residents
{
    private const LEAVING = ['discharged', 'deceased'];

    public static function list(array $q): array
    {
        $r = ResidentModel::list($q);
        return ['rows' => $r['rows'], 'meta' => ['page' => $q['page'], 'pageSize' => $q['pageSize'], 'total' => $r['total'], 'totalPages' => max(1, (int) ceil($r['total'] / $q['pageSize']))]];
    }

    public static function get(int $id): array
    {
        $resident = ResidentModel::findById($id) ?? throw ApiError::notFound('Resident not found.');
        return [...$resident, 'pendingArchiveRequest' => DeletionRequestModel::findPendingForResident($id)];
    }

    public static function create(array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($d, $actor, $ip) {
            $id = ResidentModel::create($d, (int) $actor['id']);
            $created = ResidentModel::findById($id);
            Audit::record((int) $actor['id'], 'resident.create', 'resident', $id, ip: $ip);
            return $created;
        });
    }

    public static function update(int $id, array $d, array $actor, string $ip): array
    {
        [$before, $after] = Db::transaction(function () use ($id, $d, $actor, $ip) {
            $before = ResidentModel::findById($id) ?? throw ApiError::notFound('Resident not found.');
            if ($before['status'] === 'archived') throw ApiError::conflict('This resident is archived. Restore the record before editing.');
            ResidentModel::update($id, $d);
            // Leaving for good frees the bed; a hospital stay keeps it.
            if (in_array($d['status'] ?? null, self::LEAVING, true) && $d['status'] !== $before['status']) {
                Rooms::endForLeaving($id, $d['status'], $actor);
            }
            $after = ResidentModel::findById($id);
            [$b, $a] = self::diff($before, $after);
            if ($a) Audit::record((int) $actor['id'], 'resident.update', 'resident', $id, $b, $a, $ip);
            return [$before, $after];
        });
        // Sent to hospital: the family gets a "please call the center" notification. A death is never announced automatically.
        if ($after['status'] === 'hospital' && $before['status'] !== 'hospital') Notifications::residentWentToHospital($id);
        return $after;
    }

    /** Office or clinical staff ask an Admin to archive. At most one pending request per resident. */
    public static function requestArchive(int $id, string $reason, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($id, $reason, $actor, $ip) {
            $resident = ResidentModel::findById($id) ?? throw ApiError::notFound('Resident not found.');
            if ($resident['status'] === 'archived') throw ApiError::conflict('This resident is already archived.');
            if (DeletionRequestModel::findPendingForResident($id)) throw ApiError::conflict('An archive request for this resident is already waiting for approval.');
            $requestId = DeletionRequestModel::create($id, (int) $actor['id'], $reason);
            Audit::record((int) $actor['id'], 'resident.archive_request', 'resident', $id, ip: $ip);
            return DeletionRequestModel::findById($requestId);
        });
    }

    /** Admin archives directly with a reason. */
    public static function archive(int $id, string $reason, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($id, $reason, $actor, $ip) {
            $resident = ResidentModel::findById($id) ?? throw ApiError::notFound('Resident not found.');
            if ($resident['status'] === 'archived') throw ApiError::conflict('This resident is already archived.');
            ResidentModel::setArchived($id, true);
            Rooms::endForLeaving($id, 'archived', $actor);
            DeletionRequestModel::cancelPendingForResident($id);
            Audit::record((int) $actor['id'], 'resident.archive', 'resident', $id, ['status' => $resident['status']], ['status' => 'archived', 'reason' => $reason], $ip);
            return ResidentModel::findById($id);
        });
    }

    public static function restore(int $id, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($id, $actor, $ip) {
            $resident = ResidentModel::findById($id) ?? throw ApiError::notFound('Resident not found.');
            if ($resident['status'] !== 'archived') throw ApiError::conflict('This resident is not archived.');
            ResidentModel::setArchived($id, false);
            Audit::record((int) $actor['id'], 'resident.restore', 'resident', $id, ['status' => 'archived'], ['status' => 'active'], $ip);
            return ResidentModel::findById($id);
        });
    }

    /** Admin approves or rejects an archive request. Approving archives the resident in the same transaction. */
    public static function reviewArchiveRequest(int $id, array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($id, $d, $actor, $ip) {
            $request = DeletionRequestModel::findById($id, true) ?? throw ApiError::notFound('Archive request not found.');
            if ($request['status'] !== 'pending') throw ApiError::conflict('This request has already been reviewed.');
            if ((int) $request['requestedById'] === (int) $actor['id']) throw ApiError::forbidden('You cannot review your own request.');
            $rid = (int) $request['residentId'];
            if ($d['decision'] === 'approve') {
                ResidentModel::setArchived($rid, true);
                Rooms::endForLeaving($rid, 'archived', $actor);
                DeletionRequestModel::review($id, 'approved', (int) $actor['id'], $d['note'] ?? null);
                Audit::record((int) $actor['id'], 'resident.archive', 'resident', $rid, ['status' => $request['residentStatus']], ['status' => 'archived', 'requestId' => $id], $ip);
            } else {
                DeletionRequestModel::review($id, 'rejected', (int) $actor['id'], $d['note'] ?? null);
                Audit::record((int) $actor['id'], 'resident.archive_reject', 'resident', $rid, null, ['requestId' => $id], $ip);
            }
            return DeletionRequestModel::findById($id);
        });
    }

    private static function diff(array $before, array $after): array
    {
        $b = [];
        $a = [];
        foreach ($after as $k => $v) {
            if (in_array($k, ['updatedAt', 'age'], true)) continue;
            if (($before[$k] ?? null) !== $v) { $b[$k] = $before[$k] ?? null; $a[$k] = $v; }
        }
        return [$b, $a];
    }

    public static function assertEditable(int $residentId): array
    {
        $r = ResidentModel::findById($residentId) ?? throw ApiError::notFound('Resident not found.');
        if ($r['status'] === 'archived') throw ApiError::conflict('This resident is archived. Restore the record before editing.');
        return $r;
    }

    public static function assertExists(int $residentId): void
    {
        if (!ResidentModel::findById($residentId)) throw ApiError::notFound('Resident not found.');
    }
}
