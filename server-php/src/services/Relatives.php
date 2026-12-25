<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\RelativeModel;
use App\Models\UserModel;

/** Links between residents and relative accounts, with recorded consent. */
final class Relatives
{
    public static function list(int $residentId): array
    {
        Residents::assertExists($residentId);
        return RelativeModel::listForResident($residentId);
    }

    /** Link an existing relative account, or create a new one (with an activation link). */
    public static function link(int $residentId, array $d, array $actor, string $ip): array
    {
        Residents::assertEditable($residentId);
        $actorId = (int) $actor['id'];
        [$link, $user, $invite] = Db::transaction(function () use ($residentId, $d, $actorId, $ip) {
            $invite = null;
            if (!empty($d['newRelative'])) {
                $id = UserModel::create([...$d['newRelative'], 'role' => 'relative']);
                $user = UserModel::findById($id);
                $invite = Invites::create($user, $actorId);
                Audit::record($actorId, 'user.create', 'user', $id, after: ['role' => 'relative'], ip: $ip);
            } else {
                $user = Db::value('SELECT deleted_at IS NULL FROM users WHERE id = ?', [(int) $d['relativeUserId']]) ? UserModel::findById((int) $d['relativeUserId']) : null;
                $user ?? throw ApiError::notFound('Relative account not found.');
                if ($user['role'] !== 'relative') throw ApiError::badRequest('Only accounts with the Relative role can be linked.');
            }

            $existing = RelativeModel::findByPair($residentId, (int) $user['id']);
            if ($existing && $existing['active']) throw ApiError::conflict('This relative is already linked to this resident.');
            if ($existing) {
                RelativeModel::reactivate((int) $existing['id'], $d, $actorId);
                $linkId = (int) $existing['id'];
            } else {
                $linkId = RelativeModel::create($residentId, (int) $user['id'], $d, $actorId);
            }
            Audit::record($actorId, 'relative.link', 'resident', $residentId,
                after: ['relativeUserId' => (int) $user['id'], 'accessLevel' => $d['accessLevel'], 'photoConsent' => $d['photoConsent']], ip: $ip);
            return [RelativeModel::findById($linkId), $user, $invite];
        });
        return ['link' => $link, ...($invite ? Invites::deliver($user, $invite) : [])];
    }

    public static function update(int $linkId, array $d, array $actor, string $ip): ?array
    {
        $existing = RelativeModel::findById($linkId) ?? throw ApiError::notFound('Link not found.');
        Residents::assertEditable((int) $existing['residentId']);
        RelativeModel::update($linkId, $d);

        $active = $d['active'] ?? null;
        $action = $active === false ? 'relative.unlink' : ($active === true && !$existing['active'] ? 'relative.relink' : 'relative.update');
        Audit::record((int) $actor['id'], $action, 'resident', (int) $existing['residentId'],
            ['accessLevel' => $existing['accessLevel'], 'photoConsent' => $existing['photoConsent'], 'active' => $existing['active']],
            ['accessLevel' => $d['accessLevel'] ?? $existing['accessLevel'], 'photoConsent' => $d['photoConsent'] ?? $existing['photoConsent'],
                'active' => $d['active'] ?? $existing['active'], 'relativeUserId' => $existing['relativeUserId']], $ip);
        return RelativeModel::findById($linkId);
    }
}
