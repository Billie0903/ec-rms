import { pool } from '../config/db.js';

/** purpose: 'activate' (first password) or 'reset' (forgotten password). A link only works for its own purpose. */
export async function findValidByTokenHash(tokenHash, db = pool, purpose = 'activate') {
  const [rows] = await db.query(
    `SELECT i.id, i.user_id, i.expires_at, i.used_at, (i.expires_at <= NOW()) AS expired,
            u.full_name, u.email, u.phone, u.role, u.status AS user_status
       FROM account_invites i
       JOIN users u ON u.id = i.user_id
      WHERE i.token_hash = ? AND i.purpose = ?`,
    [tokenHash, purpose],
  );
  return rows[0] || null;
}

export async function markUsed(id, db = pool) {
  await db.query('UPDATE account_invites SET used_at = NOW() WHERE id = ?', [id]);
}

/** ttlMinutes is counted by the database clock, like the expiry checks. */
export async function create({ userId, tokenHash, ttlMinutes, createdBy, purpose = 'activate' }, db = pool) {
  const [result] = await db.query(
    'INSERT INTO account_invites (user_id, purpose, token_hash, expires_at, created_by) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE, ?)',
    [userId, purpose, tokenHash, ttlMinutes, createdBy],
  );
  return result.insertId;
}

/** Older unused links stop working when a new one is issued. */
export async function invalidateForUser(userId, db = pool, purpose = 'activate') {
  await db.query('UPDATE account_invites SET expires_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()', [userId, purpose]);
}
