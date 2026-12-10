import { env } from '../config/env.js';
import * as inviteModel from '../models/invite.model.js';
import { generateToken, hashToken } from '../utils/tokens.js';
import { sendActivationEmail, sendResetEmail } from './mail.service.js';

/** Create a single-use activation link. Returns the link (shown once to the Admin). */
export async function createInvite(user, createdBy, conn) {
  const token = generateToken();
  await inviteModel.invalidateForUser(user.id, conn, 'activate');
  await inviteModel.create({ userId: user.id, tokenHash: hashToken(token), ttlMinutes: env.inviteTtlHours * 60, createdBy }, conn);
  return `${env.clientUrl}/activate/${token}`;
}

/** Email the activation link when the person has an email. The Admin can always copy it for Zalo. */
export async function deliverInvite(user, link) {
  if (!user.email) return { activationLink: link, emailSent: false };
  const { sent } = await sendActivationEmail({ to: user.email, fullName: user.full_name, link });
  return { activationLink: link, emailSent: sent };
}

/**
 * Create a single-use password reset link (valid RESET_TTL_MINUTES, 60 by default).
 * Older unused reset links for the same person stop working.
 */
export async function createResetLink(user, createdBy, conn) {
  const token = generateToken();
  await inviteModel.invalidateForUser(user.id, conn, 'reset');
  await inviteModel.create({ userId: user.id, purpose: 'reset', tokenHash: hashToken(token), ttlMinutes: env.resetTtlMinutes, createdBy }, conn);
  return `${env.clientUrl}/reset-password/${token}`;
}

export async function deliverResetLink(user, link) {
  if (!user.email) return { sent: false };
  return sendResetEmail({ to: user.email, fullName: user.full_name, link });
}
