<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Bell notifications for relatives (notifications + notification_recipients). */
final class NotificationModel
{
    /**
     * Relatives who should receive a notification about a resident: active links only,
     * never disabled accounts. 'all' | 'full' | 'urgent' (full or emergency contact) | 'photos' (full + photo consent).
     */
    public static function recipientsFor(int $residentId, string $audience): array
    {
        $filter = [
            'all' => '',
            'full' => "AND rr.access_level = 'full'",
            'urgent' => "AND (rr.access_level = 'full' OR rr.is_emergency_contact = 1)",
            'photos' => "AND rr.access_level = 'full' AND rr.photo_consent = 1",
        ][$audience] ?? throw new \InvalidArgumentException("Unknown audience: {$audience}");
        return Db::query(
            "SELECT u.id, u.full_name AS fullName, u.email, u.status
               FROM resident_relatives rr JOIN users u ON u.id = rr.relative_user_id
              WHERE rr.resident_id = ? AND rr.active = 1 AND u.status <> 'disabled' {$filter}
              ORDER BY u.id",
            [$residentId]);
    }

    public static function create(int $residentId, string $kind, string $title, ?string $body, string $audience, ?int $createdBy, array $recipientIds): int
    {
        $id = Db::insert('INSERT INTO notifications (resident_id, kind, title, body, audience, created_by) VALUES (?, ?, ?, ?, ?, ?)',
            [$residentId, $kind, $title, $body, $audience, $createdBy]);
        foreach ($recipientIds as $userId) Db::exec('INSERT INTO notification_recipients (notification_id, user_id) VALUES (?, ?)', [$id, $userId]);
        return $id;
    }

    /** Was a notification of this kind sent about this resident in the last few hours? */
    public static function sentRecently(int $residentId, string $kind, int $hours): bool
    {
        return (bool) Db::one('SELECT 1 FROM notifications WHERE resident_id = ? AND kind = ? AND created_at > NOW() - INTERVAL ? HOUR LIMIT 1', [$residentId, $kind, $hours]);
    }

    public static function markEmailed(int $notificationId, int $userId): void
    {
        Db::exec('UPDATE notification_recipients SET emailed_at = NOW() WHERE notification_id = ? AND user_id = ?', [$notificationId, $userId]);
    }

    public static function listForUser(int $userId, bool $unreadOnly, int $limit, int $offset): array
    {
        $where = 'nr.user_id = ?' . ($unreadOnly ? ' AND nr.read_at IS NULL' : '');
        $total = (int) Db::value("SELECT COUNT(*) FROM notification_recipients nr WHERE {$where}", [$userId]);
        $rows = Db::query(
            "SELECT n.id, n.kind, n.title, n.body, n.created_at AS createdAt, nr.read_at AS readAt,
                    n.resident_id AS residentId, r.full_name AS residentName
               FROM notification_recipients nr
               JOIN notifications n ON n.id = nr.notification_id
               JOIN residents r ON r.id = n.resident_id
              WHERE {$where}
              ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?",
            [$userId, $limit, $offset]);
        return ['rows' => $rows, 'total' => $total];
    }

    public static function unreadCount(int $userId): int
    {
        return (int) Db::value('SELECT COUNT(*) FROM notification_recipients WHERE user_id = ? AND read_at IS NULL', [$userId]);
    }

    /** False when the notification is not in this person's inbox. */
    public static function markRead(int $notificationId, int $userId): bool
    {
        if (!Db::one('SELECT 1 FROM notification_recipients WHERE notification_id = ? AND user_id = ?', [$notificationId, $userId])) return false;
        Db::exec('UPDATE notification_recipients SET read_at = COALESCE(read_at, NOW()) WHERE notification_id = ? AND user_id = ?', [$notificationId, $userId]);
        return true;
    }

    public static function markAllRead(int $userId): void
    {
        Db::exec('UPDATE notification_recipients SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [$userId]);
    }

    /** Staff: what was sent about a resident. */
    public static function listForResident(int $residentId, int $limit = 30): array
    {
        return Db::query(
            'SELECT n.id, n.kind, n.title, n.body, n.audience, n.created_at AS createdAt, u.full_name AS createdByName,
                    COUNT(nr.user_id) AS recipients, COUNT(nr.read_at) AS readCount, COUNT(nr.emailed_at) AS emailedCount
               FROM notifications n
               LEFT JOIN users u ON u.id = n.created_by
               LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
              WHERE n.resident_id = ?
              GROUP BY n.id ORDER BY n.created_at DESC, n.id DESC LIMIT ?',
            [$residentId, $limit]);
    }
}
