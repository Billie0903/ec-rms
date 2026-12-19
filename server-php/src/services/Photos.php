<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Models\PhotoModel;
use App\Models\RelativeModel;
use App\Models\ResidentModel;
use App\Models\UserModel;
use App\Permissions;
use App\Util;

/** Resident profile photos, weekly photo updates, account photos, and serving the files. */
final class Photos
{
    private static function withUrl(?array $p): ?array
    {
        if (!$p) return null;
        unset($p['fileName']);
        return [...$p, 'url' => Util::photoUpdateUrl($p['id'])];
    }

    // ---------- Resident profile photo ----------

    public static function setProfilePhoto(int $residentId, string $tmp, array $actor, string $ip): ?array
    {
        Residents::assertEditable($residentId);
        $old = PhotoModel::getResidentPhotoFile($residentId);
        $fileName = Images::save($tmp, 'profile');
        try {
            PhotoModel::setResidentPhotoFile($residentId, $fileName);
        } catch (\Throwable $e) {
            Images::delete($fileName);
            throw $e;
        }
        Images::delete($old);
        Audit::record((int) $actor['id'], $old ? 'resident.photo_replace' : 'resident.photo_add', 'resident', $residentId, ip: $ip);
        return ResidentModel::findById($residentId);
    }

    public static function removeProfilePhoto(int $residentId, array $actor, string $ip): ?array
    {
        Residents::assertEditable($residentId);
        $old = PhotoModel::getResidentPhotoFile($residentId) ?? throw ApiError::notFound('This resident has no photo.');
        PhotoModel::setResidentPhotoFile($residentId, null);
        Images::delete($old);
        Audit::record((int) $actor['id'], 'resident.photo_remove', 'resident', $residentId, ip: $ip);
        return ResidentModel::findById($residentId);
    }

    // ---------- Photo updates (staff side) ----------

    public static function listUpdates(int $residentId): array
    {
        Residents::assertExists($residentId);
        return array_map([self::class, 'withUrl'], PhotoModel::listForResident($residentId));
    }

    public static function createUpdate(int $residentId, string $tmp, ?string $caption, array $actor, string $ip): ?array
    {
        Residents::assertEditable($residentId);
        $fileName = Images::save($tmp, 'update');
        try {
            $id = PhotoModel::create($residentId, $fileName, $caption, (int) $actor['id']);
        } catch (\Throwable $e) {
            Images::delete($fileName);
            throw $e;
        }
        Audit::record((int) $actor['id'], 'photo_update.create', 'photo_update', $id, after: ['residentId' => $residentId], ip: $ip);
        Notifications::photosPosted($residentId);
        return self::withUrl(PhotoModel::findById($id));
    }

    private static function loadEditable(int $id, array $actor): array
    {
        $p = PhotoModel::findById($id) ?? throw ApiError::notFound('Photo not found.');
        Residents::assertEditable((int) $p['residentId']);
        if ($actor['role'] !== 'admin' && (int) $p['postedBy'] !== (int) $actor['id']) {
            throw ApiError::forbidden('Only the person who posted this photo or an Admin can change it.');
        }
        return $p;
    }

    public static function updateCaption(int $id, ?string $caption, array $actor, string $ip): ?array
    {
        self::loadEditable($id, $actor);
        PhotoModel::updateCaption($id, $caption);
        Audit::record((int) $actor['id'], 'photo_update.update', 'photo_update', $id, ip: $ip);
        return self::withUrl(PhotoModel::findById($id));
    }

    public static function removeUpdate(int $id, array $actor, string $ip): void
    {
        $p = self::loadEditable($id, $actor);
        PhotoModel::remove($id);
        Images::delete($p['fileName']);
        Audit::record((int) $actor['id'], 'photo_update.delete', 'photo_update', $id, ['residentId' => $p['residentId']], ip: $ip);
    }

    // ---------- Removing photo updates after the retention time ----------

    /**
     * Deletes photo updates older than the photoRetentionDays setting (default 7), rows and files.
     * Runs after an API answer at most once an hour, so no cron job is needed.
     * Profile photos are never removed here.
     */
    public static function purgeExpiredIfDue(): void
    {
        $dir = \App\Config::get('var_dir');
        $stamp = $dir . '/photo-purge.txt';
        $last = is_file($stamp) ? (int) @file_get_contents($stamp) : 0;
        if (time() - $last < 3600) return;
        if (!is_dir($dir)) @mkdir($dir, 0750, true);
        @file_put_contents($stamp, (string) time(), LOCK_EX);
        self::purgeExpired();
    }

    /** @return int how many photo updates were removed */
    public static function purgeExpired(): int
    {
        $removed = 0;
        while ($batch = PhotoModel::listExpired(200)) {
            foreach ($batch as $p) {
                PhotoModel::remove((int) $p['id']);
                Images::delete($p['fileName']);
                $removed++;
            }
        }
        if ($removed > 0) {
            Audit::record(null, 'photo_update.expire', 'photo_update', null, after: ['count' => $removed, 'days' => PhotoModel::retentionDays()]);
        }
        return $removed;
    }

    // ---------- Serving files (GET /api/files/...) ----------
    // 404 rather than 403 everywhere, so nobody can probe which photos exist.

    public static function residentPhotoPath(int $residentId, array $user): string
    {
        if (!Permissions::can($user['role'], 'residents.read') && !RelativeModel::findActiveLink($residentId, (int) $user['id'])) throw ApiError::notFound();
        $fileName = PhotoModel::getResidentPhotoFile($residentId) ?? throw ApiError::notFound();
        return Images::path($fileName);
    }

    /** File name for "Tải về": sao-mai-2026-12-19-15.jpg (date posted, photo id). */
    public static function downloadName(int $id): string
    {
        $p = PhotoModel::findById($id);
        return 'sao-mai-' . substr((string) ($p['createdAt'] ?? ''), 0, 10) . "-{$id}.jpg";
    }

    public static function photoUpdatePath(int $id, array $user): string
    {
        $p = PhotoModel::findById($id) ?? throw ApiError::notFound();
        $role = $user['role'];
        if (Permissions::can($role, 'residents.read') && !Permissions::can($role, 'photos.read')) throw ApiError::notFound(); // Office
        if (!Permissions::can($role, 'photos.read')) {
            $link = RelativeModel::findActiveLink((int) $p['residentId'], (int) $user['id']);
            if (!$link || $link['accessLevel'] !== 'full' || !$link['photoConsent']) throw ApiError::notFound();
        }
        return Images::path($p['fileName']);
    }

    // ---------- Account photos (staff and relatives) ----------
    // Anyone may set or remove their own; an Admin may do it for others (not for the Owner).
    // Staff photos are visible to every signed-in user; a relative's only to staff and that relative.

    private static function loadAccount(int $userId, array $actor): array
    {
        $target = UserModel::findById($userId) ?? throw ApiError::notFound('Account not found.');
        if ((int) $target['id'] === (int) $actor['id']) return $target;
        if ($actor['role'] !== 'admin') throw ApiError::forbidden();
        if ($target['is_owner']) throw ApiError::forbidden("Only the Owner can change the Owner's photo.");
        return $target;
    }

    public static function setUserPhoto(int $userId, string $tmp, array $actor, string $ip): ?array
    {
        $target = self::loadAccount($userId, $actor);
        $old = UserModel::getPhotoFile($userId);
        $fileName = Images::save($tmp, 'profile');
        try {
            UserModel::setPhotoFile($userId, $fileName);
        } catch (\Throwable $e) {
            Images::delete($fileName);
            throw $e;
        }
        Images::delete($old);
        Audit::record((int) $actor['id'], $old ? 'user.photo_replace' : 'user.photo_add', 'user', (int) $target['id'], ip: $ip);
        return UserModel::findById($userId);
    }

    public static function removeUserPhoto(int $userId, array $actor, string $ip): ?array
    {
        $target = self::loadAccount($userId, $actor);
        $old = UserModel::getPhotoFile($userId) ?? throw ApiError::notFound('This account has no photo.');
        UserModel::setPhotoFile($userId, null);
        Images::delete($old);
        Audit::record((int) $actor['id'], 'user.photo_remove', 'user', (int) $target['id'], ip: $ip);
        return UserModel::findById($userId);
    }

    public static function userPhotoPath(int $userId, array $viewer): string
    {
        $target = UserModel::findById($userId);
        $allowed = $target && ($target['role'] !== 'relative' || $viewer['role'] !== 'relative' || (int) $viewer['id'] === (int) $target['id']);
        $fileName = $allowed ? UserModel::getPhotoFile($userId) : null;
        if (!$fileName) throw ApiError::notFound('Photo not found.');
        return Images::path($fileName);
    }
}
