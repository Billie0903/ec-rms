import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import * as model from '../models/assignment.model.js';
import * as roomModel from '../models/room.model.js';
import * as residentModel from '../models/resident.model.js';
import * as audit from './audit.service.js';

/** The Head nurse's screen: nurses with their load, and living residents grouped by room. */
export async function overview() {
  const [nurses, residents, settings] = await Promise.all([model.listNurses(), model.listLivingResidents(), roomModel.getSettings()]);
  const rooms = [];
  for (const r of residents) {
    const key = r.roomId ?? 'none';
    let room = rooms.find((x) => x.key === key);
    if (!room) {
      room = { key, roomId: r.roomId, roomCode: r.roomCode, roomType: r.roomType, floor: r.floor, zone: r.zone, residents: [] };
      rooms.push(room);
    }
    room.residents.push({ id: r.id, fullName: r.fullName, gender: r.gender, status: r.status, mobilityLevel: r.mobilityLevel,
      fallRisk: r.fallRisk, bedCode: r.bedCode, primaryNurseId: r.primaryNurseId });
  }
  return {
    target: settings.nurseTarget,
    nurses,
    unassignedCount: residents.filter((r) => !r.primaryNurseId).length,
    rooms,
  };
}

/** Names only, for the nurse filter on the resident list. */
export async function nurseOptions() {
  return (await model.listNurses()).map(({ id, fullName, role }) => ({ id, fullName, role }));
}

/**
 * Give residents a primary nurse (or none). Going over the target (8) is allowed,
 * but only after the Head nurse confirms the warning.
 */
async function assign(conn, residentIds, nurseId, acknowledgeOverTarget, settings) {
  if (nurseId === null) {
    await model.setPrimaryNurse(residentIds, null, conn);
    return null;
  }
  const nurse = await model.findNurse(nurseId, conn);
  if (!nurse) throw ApiError.badRequest('Choose an active nurse.', [{ field: 'nurseId', message: 'Choose an active nurse.' }]);
  const current = await model.countForNurse(nurseId, conn);
  const after = current + residentIds.length;
  if (after > settings.nurseTarget && !acknowledgeOverTarget) {
    throw new ApiError(409, 'OVER_TARGET', `${nurse.fullName} would have ${after} residents, over the target of ${settings.nurseTarget}.`,
      { nurse: nurse.fullName, count: after, target: settings.nurseTarget });
  }
  await model.setPrimaryNurse(residentIds, nurseId, conn);
  return { nurse, overTarget: after > settings.nurseTarget };
}

export async function assignResident(residentId, { nurseId, acknowledgeOverTarget }, actor, ip) {
  return withTransaction(async (conn) => {
    const [[row]] = await conn.query('SELECT id FROM residents WHERE id = ? FOR UPDATE', [residentId]);
    if (!row) throw ApiError.notFound('Resident not found.');
    const resident = await residentModel.findById(residentId, conn);
    if (!['active', 'hospital'].includes(resident.status)) {
      throw new ApiError(409, 'RESIDENT_NOT_LIVING_HERE', 'Only residents living at the center can have a primary nurse.');
    }
    if (resident.primaryNurseId === nurseId) return resident;

    const settings = await roomModel.getSettings(conn);
    const result = await assign(conn, [residentId], nurseId, acknowledgeOverTarget, settings);
    await audit.record({ actorId: actor.id, action: 'resident.primary_nurse', entityType: 'resident', entityId: residentId,
      before: { nurse: resident.primaryNurseName ?? null }, after: { nurse: result?.nurse.fullName ?? null, overTarget: result?.overTarget ?? false }, ip }, conn);
    return residentModel.findById(residentId, conn);
  });
}

export async function assignRoom(roomId, { nurseId, acknowledgeOverTarget }, actor, ip) {
  return withTransaction(async (conn) => {
    const room = await roomModel.findRoom(roomId, conn);
    if (!room) throw ApiError.notFound('Room not found.');
    // Only residents who don't already have this nurse count towards the new load.
    const ids = (await model.livingResidentsInRoom(roomId, conn)).filter((r) => r.primaryNurseId !== nurseId).map((r) => r.id);
    if (!ids.length) return { changed: 0 };

    const settings = await roomModel.getSettings(conn);
    const result = await assign(conn, ids, nurseId, acknowledgeOverTarget, settings);
    await audit.record({ actorId: actor.id, action: 'room.primary_nurse', entityType: 'room', entityId: roomId,
      after: { room: room.code, nurse: result?.nurse.fullName ?? null, residents: ids.length, overTarget: result?.overTarget ?? false }, ip }, conn);
    return { changed: ids.length };
  });
}

/**
 * Give several chosen residents the same nurse (or none) in one step, from the
 * filtered list. Residents who already have that nurse, or who no longer live
 * here, are skipped; only the others count towards the target.
 */
export async function assignMany({ residentIds, nurseId, acknowledgeOverTarget }, actor, ip) {
  return withTransaction(async (conn) => {
    const living = await model.livingResidentsByIds(residentIds, conn);
    const ids = living.filter((r) => r.primaryNurseId !== nurseId).map((r) => r.id);
    if (!ids.length) return { changed: 0 };

    const settings = await roomModel.getSettings(conn);
    const result = await assign(conn, ids, nurseId, acknowledgeOverTarget, settings);
    await audit.record({ actorId: actor.id, action: 'residents.primary_nurse', entityType: 'resident', entityId: null,
      after: { residentIds: ids, nurse: result?.nurse.fullName ?? null, overTarget: result?.overTarget ?? false }, ip }, conn);
    return { changed: ids.length };
  });
}
