<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Archive requests (table deletion_requests): a resident is never deleted, only archived after Admin approval. */
final class DeletionRequestModel
{
    private const SELECT = '
  SELECT d.id, d.resident_id AS residentId, r.full_name AS residentName, r.resident_code AS residentCode,
         r.status AS residentStatus, d.reason, d.status, d.review_note AS reviewNote,
         d.requested_by AS requestedById, rq.full_name AS requestedByName,
         d.reviewed_by AS reviewedById, rv.full_name AS reviewedByName,
         d.created_at AS createdAt, d.reviewed_at AS reviewedAt
    FROM deletion_requests d
    JOIN residents r ON r.id = d.resident_id
    JOIN users rq ON rq.id = d.requested_by
    LEFT JOIN users rv ON rv.id = d.reviewed_by';

    public static function list(string $status): array
    {
        return $status === 'all'
            ? Db::query(self::SELECT . ' ORDER BY d.created_at DESC')
            : Db::query(self::SELECT . ' WHERE d.status = ? ORDER BY d.created_at DESC', [$status]);
    }

    public static function findById(int $id, bool $forUpdate = false): ?array
    {
        return Db::one(self::SELECT . ' WHERE d.id = ?' . ($forUpdate ? ' FOR UPDATE' : ''), [$id]);
    }

    public static function findPendingForResident(int $residentId): ?array
    {
        return Db::one(self::SELECT . " WHERE d.resident_id = ? AND d.status = 'pending'", [$residentId]);
    }

    public static function create(int $residentId, int $requestedBy, string $reason): int
    {
        return Db::insert('INSERT INTO deletion_requests (resident_id, requested_by, reason) VALUES (?, ?, ?)', [$residentId, $requestedBy, $reason]);
    }

    public static function review(int $id, string $status, int $reviewedBy, ?string $note): void
    {
        Db::exec('UPDATE deletion_requests SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = NOW() WHERE id = ?', [$status, $reviewedBy, $note, $id]);
    }

    public static function cancelPendingForResident(int $residentId): void
    {
        Db::exec("UPDATE deletion_requests SET status = 'cancelled' WHERE resident_id = ? AND status = 'pending'", [$residentId]);
    }
}
