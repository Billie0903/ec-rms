<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\UserModel;
use App\Permissions;

/** Staff and relative accounts (Admin screen). */
final class Users
{
    /** Office sees every account except Admins; Admins see all. */
    public static function list(array $q, ?array $actor = null): array
    {
        $rows = UserModel::list($q);
        if ($actor && self::limited($actor)) $rows = array_values(array_filter($rows, fn ($u) => $u['role'] !== 'admin'));
        return $rows;
    }

    /** True for someone who manages accounts without users.manage (Office): Admin accounts are out of reach. */
    private static function limited(array $actor): bool
    {
        return !Permissions::can($actor['role'], 'users.manage');
    }

    /** Office may not touch an Admin account, nor make anyone an Admin. */
    private static function assertReach(array $actor, ?array $target, ?string $newRole = null): void
    {
        if (!self::limited($actor)) return;
        if (($target && $target['role'] === 'admin') || $newRole === 'admin') {
            throw ApiError::forbidden('Only an Admin can create or change Admin accounts.');
        }
    }

    /** Create any account (staff or relative) and issue an activation link. */
    public static function create(array $d, array $actor, string $ip): array
    {
        self::assertReach($actor, null, $d['role']);
        [$user, $link] = Db::transaction(function () use ($d, $actor, $ip) {
            $id = UserModel::create($d);
            $u = UserModel::findById($id);
            $l = Invites::create($u, (int) $actor['id']);
            Audit::record((int) $actor['id'], 'user.create', 'user', $id, after: ['role' => $d['role']], ip: $ip);
            return [$u, $l];
        });
        return ['user' => $user, ...Invites::deliver($user, $link)];
    }

    public static function update(int $id, array $d, array $actor, string $ip): array
    {
        return Db::transaction(function () use ($id, $d, $actor, $ip) {
            $before = UserModel::findById($id) ?? throw ApiError::notFound('User not found.');
            $actorId = (int) $actor['id'];
            self::assertReach($actor, $before, $d['role'] ?? null);

            if ($before['is_owner'] && $actorId !== (int) $before['id']) throw ApiError::forbidden('The Owner account can only be changed by the Owner.');
            if ($before['is_owner'] && ((!empty($d['role']) && $d['role'] !== 'admin') || ($d['status'] ?? null) === 'disabled')) {
                throw ApiError::forbidden('The Owner account cannot be demoted or disabled.');
            }
            // Email and phone are how people sign in. Every account keeps at least one; relatives keep a phone.
            $email = array_key_exists('email', $d) ? $d['email'] : $before['email'];
            $phone = array_key_exists('phone', $d) ? $d['phone'] : $before['phone'];
            $role = $d['role'] ?? $before['role'];
            if ($role === 'relative' && !$phone) throw ApiError::badRequest('A relative needs a phone number to sign in.', [['field' => 'phone', 'message' => 'Required for relatives.']]);
            if (!$email && !$phone) throw ApiError::badRequest('Enter an email or a phone number.', [['field' => 'email', 'message' => 'Enter an email or a phone number.']]);
            $contactChanged = $email !== $before['email'] || $phone !== $before['phone'];
            $status = $d['status'] ?? null;
            if ($status === 'invited' && $before['status'] !== 'invited') throw ApiError::badRequest('An activated account cannot go back to invited.');
            if ($status === 'active' && $before['status'] === 'invited') throw ApiError::badRequest('The user must activate the account from their link.');

            $losesAdmin = $before['role'] === 'admin' && $before['status'] === 'active'
                && ((!empty($d['role']) && $d['role'] !== 'admin') || $status === 'disabled');
            if ($losesAdmin && UserModel::countActiveAdmins() <= 1) {
                throw ApiError::conflict('This is the last active Admin. Promote another user to Admin first.');
            }
            if ($id === $actorId && $status === 'disabled') throw ApiError::conflict('You cannot disable your own account.');

            UserModel::update($id, $d);
            $after = UserModel::findById($id);

            // Someone who can no longer be a primary nurse hands their residents back to the Head nurse.
            if (!in_array($after['role'], Permissions::NURSE_ROLES, true) || $after['status'] === 'disabled') {
                Db::exec('UPDATE residents SET primary_nurse_id = NULL WHERE primary_nurse_id = ?', [$id]);
            }

            if (!empty($d['role']) && $d['role'] !== $before['role']) {
                Audit::record($actorId, $d['role'] === 'admin' ? 'user.promote_admin' : 'user.role_change', 'user', $id,
                    ['role' => $before['role']], ['role' => $after['role']], $ip);
            }
            if ($status && $status !== $before['status']) {
                Audit::record($actorId, 'user.' . ($status === 'disabled' ? 'disable' : 'enable'), 'user', $id, ip: $ip);
            }
            if ($contactChanged) {
                // A changed sign-in email or phone: reset links sent to the old one stop working.
                Db::exec("UPDATE account_invites SET expires_at = NOW() WHERE user_id = ? AND purpose = 'reset' AND used_at IS NULL AND expires_at > NOW()", [$id]);
                Audit::record($actorId, 'user.contact_change', 'user', $id,
                    ['email' => $before['email'], 'phone' => $before['phone']], ['email' => $email, 'phone' => $phone], $ip);
            } elseif (!empty($d['fullName']) && $d['fullName'] !== $before['full_name']) {
                Audit::record($actorId, 'user.update', 'user', $id, ip: $ip);
            }
            return $after;
        });
    }

    public static function resendInvite(int $id, array $actor, string $ip): array
    {
        [$user, $link] = Db::transaction(function () use ($id, $actor, $ip) {
            $u = UserModel::findById($id) ?? throw ApiError::notFound('User not found.');
            self::assertReach($actor, $u);
            if ($u['status'] !== 'invited') throw ApiError::conflict('This account is already activated.');
            $l = Invites::create($u, (int) $actor['id']);
            Audit::record((int) $actor['id'], 'user.resend_invite', 'user', $id, ip: $ip);
            return [$u, $l];
        });
        return Invites::deliver($user, $link);
    }

    /**
     * A password reset link that the center sends by Zalo (or reads out), for someone who
     * forgot their password and has no email. Office may do this for relative accounts only.
     */
    public static function issueResetLink(int $id, array $actor, string $ip, bool $onlyRelatives = false): array
    {
        return Db::transaction(function () use ($id, $actor, $ip, $onlyRelatives) {
            $u = UserModel::findById($id) ?? throw ApiError::notFound('User not found.');
            self::assertReach($actor, $u);
            if ($onlyRelatives && $u['role'] !== 'relative') throw ApiError::forbidden('Office can only do this for relative accounts.');
            if ($u['is_owner'] && (int) $actor['id'] !== (int) $u['id']) throw ApiError::forbidden('Only the Owner can reset the Owner account. Use the setup token in config.php (see server-php/README.md).');
            if ($u['status'] === 'invited') throw ApiError::conflict('This account is not activated yet. Send the activation link again instead.');
            if ($u['status'] === 'disabled') throw ApiError::conflict('This account is disabled. Enable it first.');
            $resetLink = Invites::createReset($u, (int) $actor['id']);
            Audit::record((int) $actor['id'], 'user.reset_link', 'user', $id, ip: $ip);
            return ['resetLink' => $resetLink];
        });
    }
}
