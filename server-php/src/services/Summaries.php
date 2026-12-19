<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\SummaryModel;

/** Weekly summaries staff write and publish for families. */
final class Summaries
{
    public static function listForResident(int $residentId): array
    {
        Residents::assertExists($residentId);
        return SummaryModel::listByResident($residentId);
    }

    public static function create(int $residentId, int $actorId, array $d, string $ip): ?array
    {
        Residents::assertExists($residentId);
        if (SummaryModel::findByResidentAndWeek($residentId, $d['weekStart'])) throw ApiError::conflict('A weekly summary already exists for this week.');
        $created = Db::transaction(function () use ($residentId, $actorId, $d, $ip) {
            $id = SummaryModel::create($residentId, $d['weekStart'], $d['content'], $d['publish'], $actorId);
            Audit::record($actorId, 'summary.create', 'weekly_summary', $id,
                after: ['residentId' => $residentId, 'weekStart' => $d['weekStart'], 'published' => $d['publish']], ip: $ip);
            return SummaryModel::findById($id);
        });
        if ($d['publish']) Notifications::summaryPublished($residentId);
        return $created;
    }

    public static function update(int $id, int $actorId, array $d, string $ip): ?array
    {
        $existing = SummaryModel::findById($id) ?? throw ApiError::notFound('Weekly summary not found.');
        $publish = $d['publish'] ?? null;
        $saved = Db::transaction(function () use ($id, $actorId, $d, $publish, $existing, $ip) {
            SummaryModel::update($id, $d['content'] ?? null, $publish, $actorId);
            $updated = SummaryModel::findById($id);
            Audit::record($actorId, $publish === true && !$existing['published_at'] ? 'summary.publish' : 'summary.update', 'weekly_summary', $id,
                ['published' => (bool) $existing['published_at']], ['published' => (bool) $updated['published_at']], $ip);
            return $updated;
        });
        // Published for the first time: tell the family (bell only, no email).
        if ($publish === true && !$existing['published_at']) Notifications::summaryPublished((int) $existing['resident_id']);
        return $saved;
    }
}
