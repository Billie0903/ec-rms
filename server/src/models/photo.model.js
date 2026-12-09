import { pool } from '../config/db.js';

const SELECT = `SELECT p.id, p.resident_id AS residentId, p.file_name AS fileName, p.caption,
                       p.posted_by AS postedBy, u.full_name AS postedByName, p.created_at AS createdAt, p.updated_at AS updatedAt
                  FROM photo_updates p LEFT JOIN users u ON u.id = p.posted_by`;

export async function listForResident(residentId, limit = 100) {
  const [rows] = await pool.query(`${SELECT} WHERE p.resident_id = ? ORDER BY p.created_at DESC, p.id DESC LIMIT ?`, [residentId, limit]);
  return rows;
}

export async function findById(id) {
  const [rows] = await pool.query(`${SELECT} WHERE p.id = ?`, [id]);
  return rows[0] || null;
}

export async function create(residentId, fileName, caption, userId) {
  const [r] = await pool.query('INSERT INTO photo_updates (resident_id, file_name, caption, posted_by) VALUES (?, ?, ?, ?)',
    [residentId, fileName, caption ?? null, userId]);
  return r.insertId;
}

export async function updateCaption(id, caption) {
  await pool.query('UPDATE photo_updates SET caption = ? WHERE id = ?', [caption ?? null, id]);
}

export async function remove(id) {
  await pool.query('DELETE FROM photo_updates WHERE id = ?', [id]);
}

export async function getResidentPhotoFile(residentId) {
  const [rows] = await pool.query('SELECT photo_file AS photoFile FROM residents WHERE id = ?', [residentId]);
  return rows[0]?.photoFile ?? null;
}

export async function setResidentPhotoFile(residentId, fileName) {
  await pool.query('UPDATE residents SET photo_file = ? WHERE id = ?', [fileName, residentId]);
}
