<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** photo_updates (weekly photos for families) and the residents' profile photo file. */
final class PhotoModel
{
    /** Photo updates are kept $days days (setting photo_retention_days); older ones count as gone. */
    private static function select(): string
    {
        return 'SELECT p.id, p.resident_id AS residentId, p.file_name AS fileName, p.caption,
                       p.posted_by AS postedBy, u.full_name AS postedByName, p.created_at AS createdAt, p.updated_at AS updatedAt,
                       DATE_ADD(p.created_at, INTERVAL ? DAY) AS expiresAt
                  FROM photo_updates p LEFT JOIN users u ON u.id = p.posted_by';
    }

    public static function retentionDays(): int
    {
        return (int) RoomModel::getSettings()['photoRetentionDays'];
    }

    public static function listForResident(int $residentId, int $limit = 100): array
    {
        $days = self::retentionDays();
        return Db::query(self::select() . ' WHERE p.resident_id = ? AND p.created_at > NOW() - INTERVAL ? DAY
                                             ORDER BY p.created_at DESC, p.id DESC LIMIT ?', [$days, $residentId, $days, $limit]);
    }

    /** Null for a photo that is past its retention time, even before the clean-up has removed it. */
    public static function findById(int $id): ?array
    {
        $days = self::retentionDays();
        return Db::one(self::select() . ' WHERE p.id = ? AND p.created_at > NOW() - INTERVAL ? DAY', [$days, $id, $days]);
    }

    /** Photo updates past their retention time: [id, fileName, residentId]. */
    public static function listExpired(int $limit = 500): array
    {
        return Db::query('SELECT id, file_name AS fileName, resident_id AS residentId FROM photo_updates
                           WHERE created_at <= NOW() - INTERVAL ? DAY ORDER BY id LIMIT ?', [self::retentionDays(), $limit]);
    }

    public static function create(int $residentId, string $fileName, ?string $caption, int $userId): int
    {
        return Db::insert('INSERT INTO photo_updates (resident_id, file_name, caption, posted_by) VALUES (?, ?, ?, ?)', [$residentId, $fileName, $caption, $userId]);
    }

    public static function updateCaption(int $id, ?string $caption): void
    {
        Db::exec('UPDATE photo_updates SET caption = ? WHERE id = ?', [$caption, $id]);
    }

    public static function remove(int $id): void
    {
        Db::exec('DELETE FROM photo_updates WHERE id = ?', [$id]);
    }

    public static function getResidentPhotoFile(int $residentId): ?string
    {
        return Db::value('SELECT photo_file FROM residents WHERE id = ?', [$residentId]);
    }

    public static function setResidentPhotoFile(int $residentId, ?string $fileName): void
    {
        Db::exec('UPDATE residents SET photo_file = ? WHERE id = ?', [$fileName, $residentId]);
    }
}
