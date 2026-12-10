import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import * as userModel from '../models/user.model.js';
import { can } from '../config/permissions.js';

export const AUTH_COOKIE = 'ec_rms_token';

/** Reads the JWT cookie, loads the user, and rejects disabled accounts. */
export async function authenticate(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) throw ApiError.unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.jwt.secret);
  } catch {
    throw ApiError.unauthorized('Your session has expired. Please log in again.');
  }

  const found = await userModel.findForSession(payload.sub);
  if (!found || found.status !== 'active') throw ApiError.unauthorized();
  // A password change or reset signs out sessions that started before it.
  // (2 seconds of slack in case the database and app clocks differ slightly.)
  const { passwordChangedTs, ...user } = found;
  if (passwordChangedTs && payload.iat < Math.floor(Number(passwordChangedTs)) - 2) {
    throw ApiError.unauthorized('Your password was changed. Please log in again.');
  }

  req.user = user;
  next();
}

/** Allow only the listed roles: requireRole('admin', 'office') */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw ApiError.unauthorized();
    if (!roles.includes(req.user.role)) throw ApiError.forbidden();
    next();
  };
}

/** Allow roles that hold a permission from config/permissions.js: requirePermission('medications.write') */
export function requirePermission(permission) {
  can('admin', permission); // throws at startup on a typo
  return (req, res, next) => {
    if (!req.user) throw ApiError.unauthorized();
    if (!can(req.user.role, permission)) throw ApiError.forbidden();
    next();
  };
}
