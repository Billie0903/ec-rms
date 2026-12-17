import { pool } from '../config/db.js';
import { NURSE_ROLES } from '../config/permissions.js';
import { userPhotoUrlSql } from '../utils/photoUrls.js';

const LIVING = "('active', 'hospital')";

/** Active clinical staff who can be a primary nurse, with how many living residents each has. */
export async function listNurses(db = pool) {
  const [rows] = await db.query(
    `SELECT u.id, u.full_name AS fullName, u.role, ${userPhotoUrlSql('u')} AS photoUrl,
            COUNT(r.id) AS residentCount
       FROM users u
       LEFT JOIN residents r ON r.primary_nurse_id = u.id AND r.status IN ${LIVING}
      WHERE u.role IN (?) AND u.status = 'active'
      GROUP BY u.id
      ORDER BY FIELD(u.role, 'nurse', 'pharmacist', 'head_nurse'), u.full_name`,
    [NURSE_ROLES]);
  return rows;
}

export async function findNurse(id, db = pool) {
  const [rows] = await db.query(
    `SELECT id, full_name AS fullName, role FROM users WHERE id = ? AND role IN (?) AND status = 'active'`,
    [id, NURSE_ROLES]);
  return rows[0] || null;
}

export async function countForNurse(nurseId, db = pool) {
  const [[{ n }]] = await db.query(
    `SELECT COUNT(*) AS n FROM residents WHERE primary_nurse_id = ? AND status IN ${LIVING}`, [nurseId]);
  return n;
}

/** Living residents with their bed and primary nurse, ordered by room then bed. */
export async function listLivingResidents(db = pool) {
  const [rows] = await db.query(
    `SELECT r.id, r.full_name AS fullName, r.gender, r.status, r.mobility_level AS mobilityLevel, r.fall_risk AS fallRisk,
            r.primary_nurse_id AS primaryNurseId,
            rm.id AS roomId, rm.code AS roomCode, rm.room_type AS roomType, rm.floor, rm.zone, b.code AS bedCode
       FROM residents r
       LEFT JOIN bed_assignments ba ON ba.current_resident = r.id
       LEFT JOIN beds b ON b.id = ba.bed_id
       LEFT JOIN rooms rm ON rm.id = b.room_id
      WHERE r.status IN ${LIVING}
      ORDER BY rm.id IS NULL, rm.zone IS NULL, rm.zone, rm.floor IS NULL, rm.floor, rm.code, b.position, r.full_name`);
  return rows;
}

export async function livingResidentsInRoom(roomId, db = pool) {
  const [rows] = await db.query(
    `SELECT r.id, r.primary_nurse_id AS primaryNurseId
       FROM residents r
       JOIN bed_assignments ba ON ba.current_resident = r.id
       JOIN beds b ON b.id = ba.bed_id
      WHERE b.room_id = ? AND r.status IN ${LIVING}
      FOR UPDATE`,
    [roomId]);
  return rows;
}

/** Living residents among the given ids, locked for the bulk assignment. */
export async function livingResidentsByIds(ids, db = pool) {
  const [rows] = await db.query(
    `SELECT id, primary_nurse_id AS primaryNurseId FROM residents WHERE id IN (?) AND status IN ${LIVING} FOR UPDATE`, [ids]);
  return rows;
}

export async function setPrimaryNurse(residentIds, nurseId, db = pool) {
  if (!residentIds.length) return;
  await db.query('UPDATE residents SET primary_nurse_id = ? WHERE id IN (?)', [nurseId, residentIds]);
}
