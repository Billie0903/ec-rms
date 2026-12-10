import { pool } from '../config/db.js';

/**
 * Relatives who should receive a notification about a resident: active links only,
 * never disabled accounts. `audience`:
 *   'all'     every linked relative
 *   'full'    relatives with full access
 *   'urgent'  full access or emergency contact ("please call the center" carries no details)
 *   'photos'  full access AND photo consent
 */
export async function recipientsFor(residentId, audience, db = pool) {
  const filter = {
    all: '',
    full: "AND rr.access_level = 'full'",
    urgent: "AND (rr.access_level = 'full' OR rr.is_emergency_contact = 1)",
    photos: "AND rr.access_level = 'full' AND rr.photo_consent = 1",
  }[audience];
  if (filter === undefined) throw new Error(`Unknown audience: ${audience}`);
  const [rows] = await db.query(
    `SELECT u.id, u.full_name AS fullName, u.email, u.status
       FROM resident_relatives rr JOIN users u ON u.id = rr.relative_user_id
      WHERE rr.resident_id = ? AND rr.active = 1 AND u.status <> 'disabled' ${filter}
      ORDER BY u.id`,
    [residentId]);
  return rows;
}

export async function create({ residentId, kind, title, body = null, audience = 'all', createdBy = null }, recipientIds, db = pool) {
  const [r] = await db.query(
    'INSERT INTO notifications (resident_id, kind, title, body, audience, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [residentId, kind, title, body, audience, createdBy]);
  if (recipientIds.length) {
    await db.query('INSERT INTO notification_recipients (notification_id, user_id) VALUES ?', [recipientIds.map((id) => [r.insertId, id])]);
  }
  return r.insertId;
}

/** Was a notification of this kind sent about this resident in the last few hours? (Avoids one bell per photo.) */
export async function sentRecently(residentId, kind, hours, db = pool) {
  const [rows] = await db.query(
    'SELECT 1 FROM notifications WHERE resident_id = ? AND kind = ? AND created_at > NOW() - INTERVAL ? HOUR LIMIT 1',
    [residentId, kind, hours]);
  return rows.length > 0;
}

export async function markEmailed(notificationId, userId) {
  await pool.query('UPDATE notification_recipients SET emailed_at = NOW() WHERE notification_id = ? AND user_id = ?', [notificationId, userId]);
}

// ---------- A person's own inbox ----------

export async function listForUser(userId, { unreadOnly = false, limit = 20, offset = 0 } = {}) {
  const where = `nr.user_id = ?${unreadOnly ? ' AND nr.read_at IS NULL' : ''}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM notification_recipients nr WHERE ${where}`, [userId]);
  const [rows] = await pool.query(
    `SELECT n.id, n.kind, n.title, n.body, n.created_at AS createdAt, nr.read_at AS readAt,
            n.resident_id AS residentId, r.full_name AS residentName
       FROM notification_recipients nr
       JOIN notifications n ON n.id = nr.notification_id
       JOIN residents r ON r.id = n.resident_id
      WHERE ${where}
      ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    [userId, limit, offset]);
  return { rows, total };
}

export async function unreadCount(userId) {
  const [[{ unread }]] = await pool.query(
    'SELECT COUNT(*) AS unread FROM notification_recipients WHERE user_id = ? AND read_at IS NULL', [userId]);
  return unread;
}

/** Returns false when the notification is not in this person's inbox. */
export async function markRead(notificationId, userId) {
  const [r] = await pool.query(
    'UPDATE notification_recipients SET read_at = COALESCE(read_at, NOW()) WHERE notification_id = ? AND user_id = ?',
    [notificationId, userId]);
  return r.affectedRows > 0;
}

export async function markAllRead(userId) {
  await pool.query('UPDATE notification_recipients SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [userId]);
}

// ---------- Staff: what was sent about a resident ----------

export async function listForResident(residentId, limit = 30) {
  const [rows] = await pool.query(
    `SELECT n.id, n.kind, n.title, n.body, n.audience, n.created_at AS createdAt, u.full_name AS createdByName,
            COUNT(nr.user_id) AS recipients, COUNT(nr.read_at) AS readCount, COUNT(nr.emailed_at) AS emailedCount
       FROM notifications n
       LEFT JOIN users u ON u.id = n.created_by
       LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
      WHERE n.resident_id = ?
      GROUP BY n.id ORDER BY n.created_at DESC, n.id DESC LIMIT ?`,
    [residentId, limit]);
  return rows;
}
