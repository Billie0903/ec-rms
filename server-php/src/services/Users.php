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
        // A deleted account can't be edited, re-enabled or given a sign-in link again.
        if ($target && Db::value('SELECT deleted_at FROM users WHERE id = ?', [$target['id']])) throw ApiError::notFound('User not found.');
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
     * Remove an account that was created by mistake (wrong email, a test). Owner only, and only while it
     * was never activated: a used account keeps its name on care records, so it is disabled instead.
     */
    /**
     * Owner only. A never-activated account is removed outright. A used one keeps its row, so past care records
     * keep the name, but loses its email, phone, password, photo and family links, and disappears from the lists.
     */
    public static function delete(int $id, array $actor, string $ip): void
    {
        if (!$actor['is_owner']) throw ApiError::forbidden('Only the Owner can delete accounts.');
        $photo = Db::transaction(function () use ($id, $actor, $ip) {
            // Locked, so the person cannot activate the account while it is being removed.
            $u = Db::one('SELECT full_name, email, phone, role, status, is_owner, photo_file FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [$id])
                ?? throw ApiError::notFound('User not found.');
            if ($u['is_owner']) throw ApiError::forbidden('The Owner account cannot be deleted.');
            $residents = array_map('intval', array_column(Db::query('SELECT resident_id FROM resident_relatives WHERE relative_user_id = ? AND active = 1', [$id]), 'resident_id'));
            $nursed = array_map('intval', array_column(Db::query('SELECT id FROM residents WHERE primary_nurse_id = ?', [$id]), 'id'));
            if ($u['status'] === 'invited') {
                Db::exec('DELETE FROM resident_relatives WHERE relative_user_id = ?', [$id]);
                Db::exec('DELETE FROM users WHERE id = ?', [$id]);
            } else {
                Db::exec('DELETE FROM resident_relatives WHERE relative_user_id = ?', [$id]); // the audit entry keeps which residents
                Db::exec('UPDATE residents SET primary_nurse_id = NULL WHERE primary_nurse_id = ?', [$id]);
                Db::exec('DELETE FROM account_invites WHERE user_id = ?', [$id]);
                Db::exec("UPDATE users SET email = NULL, phone = NULL, password_hash = NULL, photo_file = NULL, status = 'disabled',
                                 password_changed_at = NOW(), deleted_at = NOW(), delete_requested_at = NULL, delete_requested_by = NULL, delete_reason = NULL
                           WHERE id = ?", [$id]);
            }
            Audit::record((int) $actor['id'], 'user.delete', 'user', $id,
                ['fullName' => $u['full_name'], 'email' => $u['email'], 'phone' => $u['phone'], 'role' => $u['role'], 'status' => $u['status'],
                 'linkedResidentIds' => $residents, 'primaryNurseOfResidentIds' => $nursed], null, $ip);
            return $u['photo_file'];
        });
        Images::delete($photo);
    }

    /** What Office and other Admins asked to have deleted: for the Owner to decide. */
    public static function deleteRequests(array $actor): array
    {
        if (!$actor['is_owner']) throw ApiError::forbidden('Only the Owner decides on these requests.');
        return UserModel::deleteRequests();
    }

    public static function requestDelete(int $id, string $reason, array $actor, string $ip): void
    {
        Db::transaction(function () use ($id, $reason, $actor, $ip) {
            $u = Db::one('SELECT id, role, status, is_owner, delete_requested_at FROM users WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::notFound('User not found.');
            self::assertReach($actor, $u);
            if ($u['is_owner']) throw ApiError::forbidden('The Owner account cannot be deleted.');
            if ($u['delete_requested_at']) throw ApiError::conflict('There is already a request for this account.');
            Db::exec('UPDATE users SET delete_requested_at = NOW(), delete_requested_by = ?, delete_reason = ? WHERE id = ?', [(int) $actor['id'], $reason, $id]);
            Audit::record((int) $actor['id'], 'user.delete_request', 'user', $id, after: ['reason' => $reason], ip: $ip);
        });
    }

    /** The Owner refuses, or the person who asked takes it back. The account stays. */
    public static function clearDeleteRequest(int $id, array $actor, string $ip): void
    {
        Db::transaction(function () use ($id, $actor, $ip) {
            $u = Db::one('SELECT delete_requested_at, delete_requested_by FROM users WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::notFound('User not found.');
            $own = (int) $u['delete_requested_by'] === (int) $actor['id'];
            if (!$actor['is_owner'] && !$own) throw ApiError::forbidden('Only the Owner or the person who asked can close this request.');
            if (!$u['delete_requested_at']) throw ApiError::notFound('There is no request for this account.');
            Db::exec('UPDATE users SET delete_requested_at = NULL, delete_requested_by = NULL, delete_reason = NULL WHERE id = ?', [$id]);
            Audit::record((int) $actor['id'], $own ? 'user.delete_withdraw' : 'user.delete_refuse', 'user', $id, ip: $ip);
        });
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
