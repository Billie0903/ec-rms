import { pool } from '../config/db.js';
import { residentPhotoUrlSql } from '../utils/photoUrls.js';

// ---------- Settings ----------

const SETTING_KEYS = { maxRooms: 'max_rooms', licensedCapacity: 'licensed_capacity', bedHoldsEnabled: 'bed_holds_enabled', nurseTarget: 'nurse_target' };
const SETTING_DEFAULTS = { maxRooms: 21, licensedCapacity: 75, bedHoldsEnabled: false, nurseTarget: 8 };

export async function getSettings(db = pool) {
  const [rows] = await db.query('SELECT setting_key, value FROM settings');
  const byKey = Object.fromEntries(rows.map((r) => [r.setting_key, r.value]));
  return {
    maxRooms: Number(byKey.max_rooms ?? SETTING_DEFAULTS.maxRooms),
    licensedCapacity: Number(byKey.licensed_capacity ?? SETTING_DEFAULTS.licensedCapacity),
    bedHoldsEnabled: (byKey.bed_holds_enabled ?? '0') === '1',
    nurseTarget: Number(byKey.nurse_target ?? SETTING_DEFAULTS.nurseTarget),
  };
}

export async function saveSettings(values, userId, db = pool) {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined || !SETTING_KEYS[name]) continue;
    const stored = typeof value === 'boolean' ? (value ? '1' : '0') : String(value);
    await db.query(
      `INSERT INTO settings (setting_key, value, updated_by) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)`,
      [SETTING_KEYS[name], stored, userId],
    );
  }
}

// ---------- Rooms ----------

const ROOM_COLUMNS = `rm.id, rm.code, rm.name, rm.room_type AS roomType, rm.floor, rm.zone, rm.note, rm.status`;

export async function listRooms(db = pool) {
  const [rooms] = await db.query(
    `SELECT ${ROOM_COLUMNS} FROM rooms rm ORDER BY rm.zone IS NULL, rm.zone, rm.floor, rm.code`);
  const [beds] = await db.query(
    `SELECT b.id, b.room_id AS roomId, b.position, b.code, b.status, b.note,
            r.id AS residentId, r.full_name AS residentName, r.gender AS residentGender,
            r.status AS residentStatus, ${residentPhotoUrlSql()} AS residentPhotoUrl, ba.start_at AS since
       FROM beds b
       LEFT JOIN bed_assignments ba ON ba.current_bed = b.id
       LEFT JOIN residents r ON r.id = ba.resident_id
      WHERE b.status <> 'removed'
      ORDER BY b.room_id, b.position`);
  return rooms.map((room) => ({
    ...room,
    beds: beds.filter((b) => b.roomId === room.id).map(toBed),
  }));
}

function toBed(b) {
  return {
    id: b.id, position: b.position, code: b.code, status: b.status, note: b.note,
    occupant: b.residentId
      ? { id: b.residentId, fullName: b.residentName, gender: b.residentGender, status: b.residentStatus, photoUrl: b.residentPhotoUrl, since: b.since }
      : null,
  };
}

export async function findRoom(id, db = pool, { lock = false } = {}) {
  const [rows] = await db.query(`SELECT ${ROOM_COLUMNS} FROM rooms rm WHERE rm.id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
  return rows[0] || null;
}

export async function findRoomWithBeds(id, db = pool) {
  const rooms = await listRooms(db);
  return rooms.find((r) => r.id === id) || null;
}

export async function countOpenRooms(db = pool) {
  const [[{ n }]] = await db.query("SELECT COUNT(*) AS n FROM rooms WHERE status = 'open'");
  return n;
}

export async function createRoom({ code, name, roomType, floor, zone, note }, db = pool) {
  const [r] = await db.query(
    'INSERT INTO rooms (code, name, room_type, floor, zone, note) VALUES (?, ?, ?, ?, ?, ?)',
    [code, name ?? null, roomType, floor ?? null, zone ?? null, note ?? null]);
  return r.insertId;
}

export async function updateRoom(id, data, db = pool) {
  const map = { code: 'code', name: 'name', roomType: 'room_type', floor: 'floor', zone: 'zone', note: 'note', status: 'status' };
  const keys = Object.keys(map).filter((k) => data[k] !== undefined);
  if (!keys.length) return;
  await db.query(`UPDATE rooms SET ${keys.map((k) => `${map[k]} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => data[k]), id]);
}

// ---------- Beds ----------

/** All beds of a room, removed ones included, with whoever is in them now. */
export async function bedsOfRoom(roomId, db = pool, { lock = false } = {}) {
  const [rows] = await db.query(
    `SELECT b.id, b.position, b.code, b.status, ba.resident_id AS residentId, r.full_name AS residentName
       FROM beds b
       LEFT JOIN bed_assignments ba ON ba.current_bed = b.id
       LEFT JOIN residents r ON r.id = ba.resident_id
      WHERE b.room_id = ? ORDER BY b.position${lock ? ' FOR UPDATE' : ''}`,
    [roomId]);
  return rows;
}

export async function insertBed(roomId, position, code, db = pool) {
  await db.query('INSERT INTO beds (room_id, position, code) VALUES (?, ?, ?)', [roomId, position, code]);
}

export async function setBedStatus(id, status, db = pool) {
  await db.query('UPDATE beds SET status = ? WHERE id = ?', [status, id]);
}

export async function updateBed(id, { status, note }, db = pool) {
  const sets = []; const params = [];
  if (status !== undefined) { sets.push('status = ?'); params.push(status); }
  if (note !== undefined) { sets.push('note = ?'); params.push(note); }
  if (!sets.length) return;
  await db.query(`UPDATE beds SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
}

export async function renameBeds(roomId, roomCode, db = pool) {
  await db.query("UPDATE beds SET code = CONCAT(?, '-', position) WHERE room_id = ?", [roomCode, roomId]);
}

/** One bed with its room and current occupant; FOR UPDATE inside a placement. */
export async function findBed(id, db = pool, { lock = false } = {}) {
  const [rows] = await db.query(
    `SELECT b.id, b.code, b.status, b.room_id AS roomId, rm.code AS roomCode, rm.status AS roomStatus,
            ba.resident_id AS occupantId
       FROM beds b JOIN rooms rm ON rm.id = b.room_id
       LEFT JOIN bed_assignments ba ON ba.current_bed = b.id
      WHERE b.id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id]);
  return rows[0] || null;
}

// ---------- Placements ----------

export async function currentPlacement(residentId, db = pool) {
  const [rows] = await db.query(
    `SELECT ba.id, ba.bed_id AS bedId, b.code AS bedCode, b.room_id AS roomId
       FROM bed_assignments ba JOIN beds b ON b.id = ba.bed_id
      WHERE ba.current_resident = ?`,
    [residentId]);
  return rows[0] || null;
}

/** Residents currently in a room, other than the one being placed. */
export async function roommates(roomId, excludeResidentId, db = pool) {
  const [rows] = await db.query(
    `SELECT r.id, r.full_name AS fullName, r.gender
       FROM bed_assignments ba JOIN beds b ON b.id = ba.bed_id JOIN residents r ON r.id = ba.resident_id
      WHERE b.room_id = ? AND ba.end_at IS NULL AND r.id <> ?`,
    [roomId, excludeResidentId]);
  return rows;
}

export async function countCurrentPlacements(db = pool) {
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM bed_assignments WHERE end_at IS NULL');
  return n;
}

export async function startPlacement({ residentId, bedId, note, genderWarning, createdBy }, db = pool) {
  const [r] = await db.query(
    'INSERT INTO bed_assignments (resident_id, bed_id, note, gender_warning, created_by) VALUES (?, ?, ?, ?, ?)',
    [residentId, bedId, note ?? null, genderWarning ? 1 : 0, createdBy]);
  return r.insertId;
}

export async function endPlacement(id, reason, endedBy, db = pool) {
  await db.query('UPDATE bed_assignments SET end_at = NOW(), end_reason = ?, ended_by = ? WHERE id = ? AND end_at IS NULL',
    [reason, endedBy, id]);
}

export async function placementHistory(residentId, db = pool) {
  const [rows] = await db.query(
    `SELECT ba.id, b.code AS bedCode, rm.code AS roomCode, rm.room_type AS roomType,
            ba.start_at AS startAt, ba.end_at AS endAt, ba.end_reason AS endReason, ba.note,
            ba.gender_warning AS genderWarning, cu.full_name AS createdByName
       FROM bed_assignments ba
       JOIN beds b ON b.id = ba.bed_id JOIN rooms rm ON rm.id = b.room_id
       LEFT JOIN users cu ON cu.id = ba.created_by
      WHERE ba.resident_id = ?
      ORDER BY ba.start_at DESC, ba.id DESC`,
    [residentId]);
  return rows.map((r) => ({ ...r, genderWarning: Boolean(r.genderWarning) }));
}
