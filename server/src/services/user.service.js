import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import * as userModel from '../models/user.model.js';
import * as audit from './audit.service.js';
import { createInvite, createResetLink, deliverInvite } from './invite.service.js';
import { NURSE_ROLES } from '../config/permissions.js';

export function list(query) {
  return userModel.list(query);
}

/** Create any account (staff or relative) and issue an activation link. */
export async function create(data, actor, ip) {
  const { user, link } = await withTransaction(async (conn) => {
    const id = await userModel.create(data, conn);
    const u = await userModel.findById(id, conn);
    const l = await createInvite(u, actor.id, conn);
    await audit.record({ actorId: actor.id, action: 'user.create', entityType: 'user', entityId: id, after: { role: data.role }, ip }, conn);
    return { user: u, link: l };
  });
  return { user, ...(await deliverInvite(user, link)) };
}

export async function update(id, data, actor, ip) {
  return withTransaction(async (conn) => {
    const before = await userModel.findById(id, conn);
    if (!before) throw ApiError.notFound('User not found.');

    if (before.is_owner && actor.id !== before.id) throw ApiError.forbidden('The Owner account can only be changed by the Owner.');
    if (before.is_owner && ((data.role && data.role !== 'admin') || data.status === 'disabled')) {
      throw ApiError.forbidden('The Owner account cannot be demoted or disabled.');
    }
    // Email and phone are how people sign in. Every account keeps at least one; relatives keep a phone.
    const email = data.email !== undefined ? data.email : before.email;
    const phone = data.phone !== undefined ? data.phone : before.phone;
    const role = data.role ?? before.role;
    if (role === 'relative' && !phone) throw ApiError.badRequest('A relative needs a phone number to sign in.', [{ field: 'phone', message: 'Required for relatives.' }]);
    if (!email && !phone) throw ApiError.badRequest('Enter an email or a phone number.', [{ field: 'email', message: 'Enter an email or a phone number.' }]);
    const contactChanged = email !== before.email || phone !== before.phone;
    if (data.status === 'invited' && before.status !== 'invited') throw ApiError.badRequest('An activated account cannot go back to invited.');
    if (data.status === 'active' && before.status === 'invited') throw ApiError.badRequest('The user must activate the account from their link.');

    const losesAdmin = before.role === 'admin' && before.status === 'active'
      && ((data.role && data.role !== 'admin') || data.status === 'disabled');
    if (losesAdmin && (await userModel.countActiveAdmins(conn)) <= 1) {
      throw ApiError.conflict('This is the last active Admin. Promote another user to Admin first.');
    }
    if (id === actor.id && data.status === 'disabled') throw ApiError.conflict('You cannot disable your own account.');

    await userModel.update(id, data, conn);
    const after = await userModel.findById(id, conn);

    // Someone who can no longer be a primary nurse hands their residents back to the Head nurse.
    if (!NURSE_ROLES.includes(after.role) || after.status === 'disabled') {
      await conn.query('UPDATE residents SET primary_nurse_id = NULL WHERE primary_nurse_id = ?', [id]);
    }

    if (data.role && data.role !== before.role) {
      await audit.record({ actorId: actor.id, action: data.role === 'admin' ? 'user.promote_admin' : 'user.role_change', entityType: 'user', entityId: id,
        before: { role: before.role }, after: { role: after.role }, ip }, conn);
    }
    if (data.status && data.status !== before.status) {
      await audit.record({ actorId: actor.id, action: `user.${data.status === 'disabled' ? 'disable' : 'enable'}`, entityType: 'user', entityId: id, ip }, conn);
    }
    if (contactChanged) {
      // A changed sign-in email or phone: reset links sent to the old one stop working.
      await conn.query("UPDATE account_invites SET expires_at = NOW() WHERE user_id = ? AND purpose = 'reset' AND used_at IS NULL AND expires_at > NOW()", [id]);
      await audit.record({ actorId: actor.id, action: 'user.contact_change', entityType: 'user', entityId: id,
        before: { email: before.email, phone: before.phone }, after: { email, phone }, ip }, conn);
    } else if (data.fullName && data.fullName !== before.full_name) {
      await audit.record({ actorId: actor.id, action: 'user.update', entityType: 'user', entityId: id, ip }, conn);
    }
    return after;
  });
}

export async function resendInvite(id, actor, ip) {
  const { user, link } = await withTransaction(async (conn) => {
    const u = await userModel.findById(id, conn);
    if (!u) throw ApiError.notFound('User not found.');
    if (u.status !== 'invited') throw ApiError.conflict('This account is already activated.');
    const l = await createInvite(u, actor.id, conn);
    await audit.record({ actorId: actor.id, action: 'user.resend_invite', entityType: 'user', entityId: id, ip }, conn);
    return { user: u, link: l };
  });
  return deliverInvite(user, link);
}

/**
 * A password reset link that the center sends by Zalo (or reads out), for someone who
 * forgot their password and has no email. The person proves who they are to the staff first.
 * onlyRelatives: Office may do this for relative accounts only.
 */
export async function issueResetLink(id, actor, ip, { onlyRelatives = false } = {}) {
  return withTransaction(async (conn) => {
    const u = await userModel.findById(id, conn);
    if (!u) throw ApiError.notFound('User not found.');
    if (onlyRelatives && u.role !== 'relative') throw ApiError.forbidden('Office can only do this for relative accounts.');
    if (u.is_owner && actor.id !== u.id) throw ApiError.forbidden('Only the Owner can reset the Owner account. Use npm run reset-owner-password on the server.');
    if (u.status === 'invited') throw ApiError.conflict('This account is not activated yet. Send the activation link again instead.');
    if (u.status === 'disabled') throw ApiError.conflict('This account is disabled. Enable it first.');
    const resetLink = await createResetLink(u, actor.id, conn);
    await audit.record({ actorId: actor.id, action: 'user.reset_link', entityType: 'user', entityId: id, ip }, conn);
    return { resetLink };
  });
}
