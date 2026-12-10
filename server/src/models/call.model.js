import { pool } from '../config/db.js';

/** People staff can phone about a resident: emergency contacts first, then guardians, then the rest. */
export async function contactsFor(residentId, db = pool) {
  const [rows] = await db.query(
    `SELECT u.id AS userId, u.full_name AS fullName, u.phone, u.email, rr.relationship, rr.access_level AS accessLevel,
            rr.is_emergency_contact AS isEmergencyContact, rr.is_legal_guardian AS isLegalGuardian
       FROM resident_relatives rr JOIN users u ON u.id = rr.relative_user_id
      WHERE rr.resident_id = ? AND rr.active = 1
      ORDER BY rr.is_emergency_contact DESC, rr.is_legal_guardian DESC, u.full_name`,
    [residentId]);
  return rows.map((r) => ({ ...r, isEmergencyContact: Boolean(r.isEmergencyContact), isLegalGuardian: Boolean(r.isLegalGuardian) }));
}

export async function listForResident(residentId, limit = 50) {
  const [rows] = await pool.query(
    `SELECT c.id, c.relative_user_id AS relativeUserId, c.contact_name AS contactName, c.phone, c.reason, c.outcome, c.note,
            c.called_at AS calledAt, u.full_name AS calledByName
       FROM family_calls c LEFT JOIN users u ON u.id = c.called_by
      WHERE c.resident_id = ?
      ORDER BY c.called_at DESC, c.id DESC LIMIT ?`,
    [residentId, limit]);
  return rows;
}

export async function create(d, db = pool) {
  const [r] = await db.query(
    `INSERT INTO family_calls (resident_id, relative_user_id, contact_name, phone, reason, outcome, note, called_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.residentId, d.relativeUserId ?? null, d.contactName, d.phone, d.reason, d.outcome, d.note ?? null, d.calledBy]);
  return r.insertId;
}

export async function findById(id, db = pool) {
  const [rows] = await db.query(
    `SELECT c.id, c.relative_user_id AS relativeUserId, c.contact_name AS contactName, c.phone, c.reason, c.outcome, c.note,
            c.called_at AS calledAt, u.full_name AS calledByName
       FROM family_calls c LEFT JOIN users u ON u.id = c.called_by WHERE c.id = ?`, [id]);
  return rows[0] || null;
}
