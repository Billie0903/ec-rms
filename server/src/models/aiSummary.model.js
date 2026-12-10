import { pool } from '../config/db.js';

/** A summary already written for exactly these facts in the last 24 hours, if any. */
export async function findCached(residentId, audience, inputHash) {
  const [rows] = await pool.query(
    `SELECT content, model, created_at AS createdAt FROM ai_summaries
      WHERE resident_id = ? AND audience = ? AND input_hash = ? AND created_at > NOW() - INTERVAL 1 DAY
      ORDER BY id DESC LIMIT 1`,
    [residentId, audience, inputHash]);
  return rows[0] || null;
}

export async function save({ residentId, audience, inputHash, content, model, createdBy }) {
  await pool.query(
    'INSERT INTO ai_summaries (resident_id, audience, input_hash, content, model, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [residentId, audience, inputHash, content, model, createdBy]);
  // Keep the cache small: older entries for this resident and audience are no longer needed.
  await pool.query(
    'DELETE FROM ai_summaries WHERE resident_id = ? AND audience = ? AND created_at < NOW() - INTERVAL 7 DAY',
    [residentId, audience]);
}

/** Facts for the staff summary that the other models don't give per period. */
export async function dosesSince(residentId, days) {
  const [rows] = await pool.query(
    `SELECT m.name, DATE_FORMAT(d.scheduled_for, '%Y-%m-%d %H:%i') AS scheduledFor, d.status, d.note
       FROM medication_administrations d JOIN medications m ON m.id = d.medication_id
      WHERE m.resident_id = ? AND d.scheduled_for >= NOW() - INTERVAL ? DAY
      ORDER BY d.scheduled_for`,
    [residentId, days]);
  return rows;
}

export async function notesSince(residentId, days, { familyOnly = false } = {}) {
  const [rows] = await pool.query(
    `SELECT category, note, visible_to_family AS visibleToFamily, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS createdAt
       FROM care_notes WHERE resident_id = ? AND created_at >= NOW() - INTERVAL ? DAY ${familyOnly ? 'AND visible_to_family = 1' : ''}
      ORDER BY created_at`,
    [residentId, days]);
  return rows;
}

export async function medicationChangesSince(residentId, days) {
  const [rows] = await pool.query(
    `SELECT name, dosage, start_date AS startDate, end_date AS endDate, active FROM medications
      WHERE resident_id = ? AND (start_date >= CURDATE() - INTERVAL ? DAY OR (end_date IS NOT NULL AND end_date >= CURDATE() - INTERVAL ? DAY))`,
    [residentId, days, days]);
  return rows;
}

/** Notes, vitals and activities of one week (Monday to Sunday), for the weekly summary draft. */
export async function weekFacts(residentId, weekStart) {
  const range = [residentId, weekStart, weekStart];
  const [[notes], [vitals], [events]] = await Promise.all([
    pool.query(`SELECT category, note, DATE_FORMAT(created_at, '%Y-%m-%d') AS day FROM care_notes
                 WHERE resident_id = ? AND visible_to_family = 1 AND created_at >= ? AND created_at < ? + INTERVAL 7 DAY ORDER BY created_at`, range),
    pool.query(`SELECT DATE_FORMAT(measured_at, '%Y-%m-%d') AS day, bp_systolic AS bpSystolic, bp_diastolic AS bpDiastolic, pulse,
                       temperature_c AS temperatureC, spo2, weight_kg AS weightKg, blood_sugar_mmol AS bloodSugarMmol
                  FROM vital_signs WHERE resident_id = ? AND measured_at >= ? AND measured_at < ? + INTERVAL 7 DAY ORDER BY measured_at`, range),
    pool.query(`SELECT title, type, DATE_FORMAT(start_at, '%Y-%m-%d %H:%i') AS startAt FROM schedules
                 WHERE resident_id = ? AND start_at >= ? AND start_at < ? + INTERVAL 14 DAY ORDER BY start_at`, range),
  ]);
  return { notes, vitals, events };
}
