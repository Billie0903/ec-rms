import { pool } from '../config/db.js';

/**
 * Medicines due on a date for residents living at the center, with any dose
 * already recorded that day. One row per medicine; the service expands the times.
 */
export async function medicinesDueOn(date, { residentId, nurseId } = {}, db = pool) {
  const where = ["r.status = 'active'", 'm.start_date <= ?', '(m.end_date IS NULL OR m.end_date >= ?)', '(m.active = 1 OR m.end_date >= ?)'];
  const params = [date, date, date];
  if (residentId) { where.push('r.id = ?'); params.push(residentId); }
  if (nurseId) { where.push('r.primary_nurse_id = ?'); params.push(nurseId); }
  const [rows] = await db.query(
    `SELECT m.id AS medicationId, m.name, m.dosage, m.route, m.times_of_day AS timesOfDay, m.instructions,
            r.id AS residentId, r.full_name AS residentName, r.status AS residentStatus,
            b.code AS bedCode, r.primary_nurse_id AS primaryNurseId
       FROM medications m
       JOIN residents r ON r.id = m.resident_id
       LEFT JOIN bed_assignments ba ON ba.current_resident = r.id
       LEFT JOIN beds b ON b.id = ba.bed_id
      WHERE ${where.join(' AND ')}
      ORDER BY b.code IS NULL, b.code, r.full_name, m.name`,
    params);
  return rows.map((m) => ({ ...m, timesOfDay: typeof m.timesOfDay === 'string' ? JSON.parse(m.timesOfDay) : m.timesOfDay }));
}

export async function recordedOn(date, medicationIds, db = pool) {
  if (!medicationIds.length) return [];
  const [rows] = await db.query(
    `SELECT d.id, d.medication_id AS medicationId, DATE_FORMAT(d.scheduled_for, '%H:%i') AS time, d.status, d.note,
            d.recorded_at AS recordedAt, u.full_name AS recordedByName
       FROM medication_administrations d LEFT JOIN users u ON u.id = d.recorded_by
      WHERE d.scheduled_for >= ? AND d.scheduled_for < ? + INTERVAL 1 DAY AND d.medication_id IN (?)`,
    [date, date, medicationIds]);
  return rows;
}

export async function findMedicationForDose(id, db = pool) {
  const [rows] = await db.query(
    `SELECT m.id, m.name, m.times_of_day AS timesOfDay, m.start_date AS startDate, m.end_date AS endDate, m.active,
            r.id AS residentId, r.status AS residentStatus
       FROM medications m JOIN residents r ON r.id = m.resident_id WHERE m.id = ?`,
    [id]);
  const m = rows[0];
  return m ? { ...m, timesOfDay: typeof m.timesOfDay === 'string' ? JSON.parse(m.timesOfDay) : m.timesOfDay } : null;
}

export async function findDose(medicationId, scheduledFor, db = pool) {
  const [rows] = await db.query(
    'SELECT id, status, note FROM medication_administrations WHERE medication_id = ? AND scheduled_for = ? FOR UPDATE',
    [medicationId, scheduledFor]);
  return rows[0] || null;
}

export async function upsertDose({ medicationId, scheduledFor, status, note, recordedBy }, db = pool) {
  await db.query(
    `INSERT INTO medication_administrations (medication_id, scheduled_for, status, note, recorded_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note), recorded_by = VALUES(recorded_by), recorded_at = NOW()`,
    [medicationId, scheduledFor, status, note ?? null, recordedBy]);
}
