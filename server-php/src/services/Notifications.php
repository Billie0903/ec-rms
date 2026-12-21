<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\App;
use App\Config;
use App\Db;
use App\Models\NotificationModel;

/*
 * Keeping families informed (see docs/SPEC.md, "Notifications").
 * - Emergencies: staff PHONE the family first (call log); the app adds a bell
 *   notification and an email that only say "please call the center".
 * - Same-day news: a staff message on the bell plus an email that only says "please sign in".
 * - Routine (weekly summary, new photos): bell only.
 * Emails and titles never carry a diagnosis, medicine name or vital sign.
 */
final class Notifications
{
    /** Which relatives get each kind. Staff messages choose 'all' or 'full'. */
    private const AUDIENCE_FOR_KIND = ['urgent' => 'urgent', 'summary' => 'all', 'photos' => 'photos'];
    /** Kinds that also send the "please sign in / please call" email. */
    private const EMAILED_KINDS = ['urgent', 'update'];
    private const PHOTO_QUIET_HOURS = 6;

    private static function residentLabel(int $residentId): string
    {
        return 'cụ ' . Db::value('SELECT full_name FROM residents WHERE id = ?', [$residentId]);
    }

    /** Insert the notification for everyone who should get it, then email those who have an email. */
    private static function notify(int $residentId, string $kind, string $title, ?string $body = null, ?string $audience = null, ?int $createdBy = null): array
    {
        $recipientAudience = self::AUDIENCE_FOR_KIND[$kind] ?? $audience;
        [$id, $people] = Db::transaction(function () use ($residentId, $kind, $title, $body, $audience, $recipientAudience, $createdBy) {
            $people = NotificationModel::recipientsFor($residentId, $recipientAudience);
            $id = NotificationModel::create($residentId, $kind, $title, $body, $audience ?? ($recipientAudience === 'all' ? 'all' : 'full'),
                $createdBy, array_map(fn ($p) => (int) $p['id'], $people));
            return [$id, $people];
        });
        // Emails go out after the response is sent: a slow mail server must not hold up the staff member.
        $toEmail = in_array($kind, self::EMAILED_KINDS, true) ? array_values(array_filter($people, fn ($p) => $p['email'] && $p['status'] === 'active')) : [];
        if ($toEmail) {
            App::afterResponse(function () use ($id, $kind, $toEmail) {
                foreach ($toEmail as $p) {
                    try {
                        if (Mail::notification($p['email'], $p['fullName'], $kind === 'urgent')['sent']) NotificationModel::markEmailed($id, (int) $p['id']);
                    } catch (\Throwable $e) {
                        error_log('Notification email failed: ' . $e->getMessage());
                    }
                }
            });
        }
        return ['id' => $id, 'recipients' => count($people), 'emailed' => count($toEmail)];
    }

    /** Automatic notifications must never break the action that triggered them. */
    private static function automatic(callable $work): ?array
    {
        try {
            return $work();
        } catch (\Throwable $e) {
            error_log('Could not create the family notification: ' . $e->getMessage());
            return null;
        }
    }

    /** Status changed to hospital. The staff member is asked to phone the family as well. */
    public static function residentWentToHospital(int $residentId): ?array
    {
        return self::automatic(function () use ($residentId) {
            $phone = Config::get('center_phone');
            return self::notify($residentId, 'urgent', 'Có thông tin quan trọng về ' . self::residentLabel($residentId),
                'Vui lòng gọi trung tâm' . ($phone ? " theo số {$phone}" : '') . ' để biết thêm chi tiết.');
        });
    }

    public static function summaryPublished(int $residentId): ?array
    {
        return self::automatic(fn () => self::notify($residentId, 'summary', 'Có bản tóm tắt tuần mới về ' . self::residentLabel($residentId)));
    }

    /** New photo updates: at most one bell every few hours, however many photos were posted. */
    public static function photosPosted(int $residentId): ?array
    {
        return self::automatic(function () use ($residentId) {
            if (NotificationModel::sentRecently($residentId, 'photos', self::PHOTO_QUIET_HOURS)) return null;
            return self::notify($residentId, 'photos', 'Có ảnh mới của ' . self::residentLabel($residentId));
        });
    }

    /**
     * Medicine or supplies running low. Title and email say nothing about the medicine; the body,
     * shown only inside the app to relatives with full access, names it.
     */
    public static function restockNeeded(int $residentId, string $what, string $body): ?array
    {
        return self::automatic(fn () => self::notify($residentId, 'update', "Cần bổ sung {$what} cho " . self::residentLabel($residentId), $body, 'full'));
    }

    /** A message staff write to a resident's family ("Thông báo cho gia đình"). */
    public static function send(int $residentId, array $d, array $actor, string $ip): array
    {
        Residents::assertEditable($residentId);
        $result = self::notify($residentId, $d['kind'], $d['title'], $d['body'] ?? null, $d['kind'] === 'urgent' ? null : $d['audience'], (int) $actor['id']);
        Audit::record((int) $actor['id'], 'notification.send', 'resident', $residentId,
            after: ['notificationId' => $result['id'], 'kind' => $d['kind'], 'recipients' => $result['recipients']], ip: $ip);
        return $result;
    }

    public static function listForResident(int $residentId): array
    {
        Residents::assertExists($residentId);
        return NotificationModel::listForResident($residentId);
    }

    public static function inbox(array $user, array $q): array
    {
        $r = NotificationModel::listForUser((int) $user['id'], $q['unread'], $q['pageSize'], ($q['page'] - 1) * $q['pageSize']);
        return ['rows' => $r['rows'], 'meta' => ['page' => $q['page'], 'pageSize' => $q['pageSize'], 'total' => $r['total'],
            'totalPages' => max(1, (int) ceil($r['total'] / $q['pageSize'])), 'unread' => NotificationModel::unreadCount((int) $user['id'])]];
    }

    public static function unreadCount(array $user): array
    {
        return ['unread' => NotificationModel::unreadCount((int) $user['id'])];
    }

    public static function markRead(int $id, array $user): array
    {
        // 404 for someone else's notification: don't reveal that it exists.
        if (!NotificationModel::markRead($id, (int) $user['id'])) throw ApiError::notFound('Notification not found.');
        return self::unreadCount($user);
    }

    public static function markAllRead(array $user): array
    {
        NotificationModel::markAllRead((int) $user['id']);
        return ['unread' => 0];
    }
}
