<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** photo_updates (weekly photos for families) and the residents' profile photo file. */
final class PhotoModel
{
    private const SELECT = 'SELECT p.id, p.resident_id AS residentId, p.file_name AS fileName, p.caption,
                       p.posted_by AS postedBy, u.full_name AS postedByName, p.created_at AS createdAt, p.updated_at AS updatedAt
                  FROM photo_updates p LEFT JOIN users u ON u.id = p.posted_by';

    public static function listForResident(int $residentId, int $limit = 100): array
    {
        return Db::query(self::SELECT . ' WHERE p.resident_id = ? ORDER BY p.created_at DESC, p.id DESC LIMIT ?', [$residentId, $limit]);
    }

    public static function findById(int $id): ?array
    {
        return Db::one(self::SELECT . ' WHERE p.id = ?', [$id]);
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
