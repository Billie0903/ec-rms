import { pool } from '../config/db.js';

const SUMMARY_COLUMNS =
  's.id, s.resident_id, s.week_start, s.content, s.source, s.published_at, s.published_by, u.full_name AS published_by_name, s.created_at, s.updated_at';

export async function residentExists(residentId, db = pool) {
  const [rows] = await db.query('SELECT id FROM residents WHERE id = ?', [residentId]);
  return Boolean(rows[0]);
}

export async function listByResident(residentId, db = pool) {
  const [rows] = await db.query(
    `SELECT ${SUMMARY_COLUMNS}
     FROM weekly_summaries s
     LEFT JOIN users u ON u.id = s.published_by
     WHERE s.resident_id = ?
     ORDER BY s.week_start DESC`,
    [residentId],
  );
  return rows;
}

export async function findById(id, db = pool) {
  const [rows] = await db.query(
    `SELECT ${SUMMARY_COLUMNS}
     FROM weekly_summaries s
     LEFT JOIN users u ON u.id = s.published_by
     WHERE s.id = ?`,
    [id],
  );
  return rows[0] || null;
}

export async function findByResidentAndWeek(residentId, weekStart, db = pool) {
  const [rows] = await db.query(
    'SELECT id FROM weekly_summaries WHERE resident_id = ? AND week_start = ?',
    [residentId, weekStart],
  );
  return rows[0] || null;
}

export async function create(
  { residentId, weekStart, content, source = 'staff', publish = false, publishedBy = null },
  db = pool,
) {
  const [result] = await db.query(
    `INSERT INTO weekly_summaries (resident_id, week_start, content, source, published_at, published_by)
     VALUES (?, ?, ?, ?, ${publish ? 'NOW()' : 'NULL'}, ?)`,
    [residentId, weekStart, content, source, publish ? publishedBy : null],
  );
  return result.insertId;
}

export async function updateById(id, { content, publish, publishedBy }, db = pool) {
  const sets = [];
  const params = [];

  if (content !== undefined) {
    sets.push('content = ?');
    params.push(content);
  }
  if (publish === true) {
    sets.push('published_at = COALESCE(published_at, NOW())', 'published_by = COALESCE(published_by, ?)');
    params.push(publishedBy);
  } else if (publish === false) {
    sets.push('published_at = NULL', 'published_by = NULL');
  }

  if (sets.length === 0) return;

  await db.query(`UPDATE weekly_summaries SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
}
