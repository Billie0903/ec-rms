<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Weekly summaries staff write for families. Same snake_case keys as the Node API. */
final class SummaryModel
{
    private const SELECT = 'SELECT s.id, s.resident_id, s.week_start, s.content, s.source, s.published_at, s.published_by, u.full_name AS published_by_name, s.created_at, s.updated_at
       FROM weekly_summaries s LEFT JOIN users u ON u.id = s.published_by';

    public static function listByResident(int $residentId): array
    {
        return Db::query(self::SELECT . ' WHERE s.resident_id = ? ORDER BY s.week_start DESC', [$residentId]);
    }

    public static function findById(int $id): ?array
    {
        return Db::one(self::SELECT . ' WHERE s.id = ?', [$id]);
    }

    public static function findByResidentAndWeek(int $residentId, string $weekStart): ?array
    {
        return Db::one('SELECT id FROM weekly_summaries WHERE resident_id = ? AND week_start = ?', [$residentId, $weekStart]);
    }

    public static function create(int $residentId, string $weekStart, string $content, bool $publish, int $publishedBy): int
    {
        return Db::insert(
            "INSERT INTO weekly_summaries (resident_id, week_start, content, source, published_at, published_by)
             VALUES (?, ?, ?, 'staff', " . ($publish ? 'NOW()' : 'NULL') . ', ?)',
            [$residentId, $weekStart, $content, $publish ? $publishedBy : null]);
    }

    public static function update(int $id, ?string $content, ?bool $publish, int $publishedBy): void
    {
        $sets = [];
        $params = [];
        if ($content !== null) { $sets[] = 'content = ?'; $params[] = $content; }
        if ($publish === true) {
            array_push($sets, 'published_at = COALESCE(published_at, NOW())', 'published_by = COALESCE(published_by, ?)');
            $params[] = $publishedBy;
        } elseif ($publish === false) {
            array_push($sets, 'published_at = NULL', 'published_by = NULL');
        }
        if (!$sets) return;
        Db::exec('UPDATE weekly_summaries SET ' . implode(', ', $sets) . ' WHERE id = ?', [...$params, $id]);
    }
}
