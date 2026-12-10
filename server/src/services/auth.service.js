import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { hashToken } from '../utils/tokens.js';
import * as userModel from '../models/user.model.js';
import * as inviteModel from '../models/invite.model.js';
import * as audit from './audit.service.js';
import { createResetLink, deliverResetLink } from './invite.service.js';

const BCRYPT_COST = 12;
// Compared against when the email or phone is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwt.secret, { expiresIn: env.jwt.expiresIn });
}

function toPublicUser(user) {
  const { password_hash, ...rest } = user; // eslint-disable-line no-unused-vars
  return rest;
}

/** identifier = { email } or { phone }, already parsed by the validator. */
export async function login({ identifier, password }, ip) {
  const user = await userModel.findByLoginWithHash(identifier);
  const passwordOk = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);

  if (!user || !passwordOk || !user.password_hash) {
    throw ApiError.unauthorized('Email, phone number or password is incorrect.');
  }
  if (user.status === 'disabled') {
    throw ApiError.forbidden('This account has been disabled. Please contact the center.');
  }

  await userModel.touchLastLogin(user.id);
  await audit.record({ actorId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, ip });

  return { user: toPublicUser(user), token: signToken(user) };
}

/** Look up an activation link without using it (for the activation page). */
export async function checkInvite(rawToken) {
  const invite = await inviteModel.findValidByTokenHash(hashToken(rawToken));
  assertInviteUsable(invite);
  return { fullName: invite.full_name, email: invite.email, phone: invite.phone, role: invite.role };
}

/** Registration step: set a password with a valid invite token. */
export async function activate({ token, password }, ip) {
  const passwordHash = await hashPassword(password);

  const user = await withTransaction(async (conn) => {
    const invite = await inviteModel.findValidByTokenHash(hashToken(token), conn);
    assertInviteUsable(invite);

    await userModel.setPasswordAndActivate(invite.user_id, passwordHash, conn);
    await inviteModel.markUsed(invite.id, conn);
    await audit.record({ actorId: invite.user_id, action: 'auth.activate', entityType: 'user', entityId: invite.user_id, ip }, conn);
    return userModel.findById(invite.user_id, conn);
  });

  return { user, token: signToken(user) };
}

function assertInviteUsable(invite) {
  if (!invite) throw ApiError.notFound('This activation link is not valid.');
  if (invite.used_at) throw ApiError.gone('This activation link has already been used. Please log in.');
  if (invite.expired) {
    throw ApiError.gone('This activation link has expired. Please ask the center for a new one.');
  }
  if (invite.user_status === 'disabled') throw ApiError.forbidden('This account has been disabled.');
}

export async function changePassword(userId, { currentPassword, newPassword }, ip) {
  const user = await userModel.findByIdWithHash(userId);
  if (!user || user.status !== 'active') {
    throw ApiError.unauthorized();
  }

  const passwordOk = await bcrypt.compare(currentPassword, user.password_hash || DUMMY_HASH);
  if (!user.password_hash || !passwordOk) {
    throw ApiError.badRequest('Current password is incorrect.', [
      { field: 'currentPassword', message: 'Current password is incorrect.' },
    ]);
  }

  const passwordHash = await hashPassword(newPassword);

  await withTransaction(async (conn) => {
    await userModel.updatePasswordHash(user.id, passwordHash, conn);
    await audit.record(
      { actorId: user.id, action: 'auth.change_password', entityType: 'user', entityId: user.id, ip },
      conn
    );
  });
  // Other devices are signed out; this one gets a fresh session.
  return { token: signToken(user) };
}
/**
 * "Quên mật khẩu?": email a reset link when the account has an email.
 * The answer is the same whether or not the account exists, so nobody can probe for accounts.
 * People without an email ask the center, which sends them a link by Zalo (issueResetLink in user.service).
 */
export async function forgotPassword({ identifier }, ip) {
  const user = await userModel.findByLoginWithHash(identifier);
  if (user && user.status === 'active' && user.email) {
    const link = await withTransaction(async (conn) => {
      const l = await createResetLink(user, null, conn);
      await audit.record({ actorId: user.id, action: 'auth.reset_requested', entityType: 'user', entityId: user.id, ip }, conn);
      return l;
    });
    // Not awaited: a slow mail server would otherwise show that this account exists.
    deliverResetLink(user, link).catch(() => {});
  }
  return { centerPhone: env.centerPhone || null };
}

/** Look up a reset link without using it (for the reset page). */
export async function checkReset(rawToken) {
  const link = await inviteModel.findValidByTokenHash(hashToken(rawToken), undefined, 'reset');
  assertResetUsable(link);
  return { fullName: link.full_name };
}

/** Set a new password from a reset link; signs out every other session and signs in here. */
export async function resetPassword({ token, password }, ip) {
  const passwordHash = await hashPassword(password);
  const user = await withTransaction(async (conn) => {
    const link = await inviteModel.findValidByTokenHash(hashToken(token), conn, 'reset');
    assertResetUsable(link);
    await userModel.updatePasswordHash(link.user_id, passwordHash, conn);
    await inviteModel.markUsed(link.id, conn);
    await inviteModel.invalidateForUser(link.user_id, conn, 'reset');
    await audit.record({ actorId: link.user_id, action: 'auth.reset_password', entityType: 'user', entityId: link.user_id, ip }, conn);
    return userModel.findById(link.user_id, conn);
  });
  return { user, token: signToken(user) };
}

function assertResetUsable(link) {
  if (!link) throw ApiError.notFound('This reset link is not valid.');
  if (link.used_at) throw ApiError.gone('This reset link has already been used.');
  if (link.expired) throw ApiError.gone('This reset link has expired. Please ask for a new one.');
  if (link.user_status !== 'active') throw ApiError.forbidden('This account cannot sign in. Please contact the center.');
}
