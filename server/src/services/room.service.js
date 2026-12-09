import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import * as roomModel from '../models/room.model.js';
import * as residentModel from '../models/resident.model.js';
import * as audit from './audit.service.js';

// Stable codes the app turns into Vietnamese messages (client/src/utils/messages.js).
const conflict = (code, message, details) => new ApiError(409, code, message, details);

function occupiedError(beds, message) {
  return conflict('BED_OCCUPIED', message, { residents: beds.map((b) => ({ id: b.residentId, fullName: b.residentName, bedCode: b.code })) });
}

/** The room map: every room with its beds and who is in them, plus totals. */
export async function overview() {
  const [rooms, settings] = await Promise.all([roomModel.listRooms(), roomModel.getSettings()]);
  const open = rooms.filter((r) => r.status === 'open');
  const beds = open.flatMap((r) => r.beds);
  const totals = {
    rooms: open.length,
    beds: beds.filter((b) => b.status === 'in_service').length,
    occupied: beds.filter((b) => b.occupant).length,
    free: beds.filter((b) => b.status === 'in_service' && !b.occupant).length,
    outOfService: beds.filter((b) => b.status === 'out_of_service').length,
  };
  return { rooms, settings, totals };
}

export async function createRoom({ bedCount, ...data }, actor, ip) {
  return withTransaction(async (conn) => {
    const settings = await roomModel.getSettings(conn);
    const openRooms = await roomModel.countOpenRooms(conn);
    if (openRooms >= settings.maxRooms) {
      throw conflict('ROOM_LIMIT', `The center is limited to ${settings.maxRooms} rooms. Raise the limit in settings first.`, { maxRooms: settings.maxRooms });
    }
    const id = await roomModel.createRoom(data, conn).catch(duplicateCode);
    for (let p = 1; p <= bedCount; p += 1) await roomModel.insertBed(id, p, `${data.code}-${p}`, conn);
    await audit.record({ actorId: actor.id, action: 'room.create', entityType: 'room', entityId: id, after: { ...data, bedCount }, ip }, conn);
    return roomModel.findRoomWithBeds(id, conn);
  });
}

export async function updateRoom(id, { bedCount, ...data }, actor, ip) {
  return withTransaction(async (conn) => {
    const room = await roomModel.findRoom(id, conn, { lock: true });
    if (!room) throw ApiError.notFound('Room not found.');
    const beds = await roomModel.bedsOfRoom(id, conn, { lock: true });
    const occupied = beds.filter((b) => b.residentId);

    if (data.status === 'closed' && room.status !== 'closed' && occupied.length) {
      throw occupiedError(occupied, 'Move the residents out of this room before closing it.');
    }
    if (data.status === 'open' && room.status === 'closed') {
      const settings = await roomModel.getSettings(conn);
      if (await roomModel.countOpenRooms(conn) >= settings.maxRooms) {
        throw conflict('ROOM_LIMIT', `The center is limited to ${settings.maxRooms} rooms.`, { maxRooms: settings.maxRooms });
      }
    }

    await roomModel.updateRoom(id, data, conn).catch(duplicateCode);
    if (data.code && data.code !== room.code) await roomModel.renameBeds(id, data.code, conn);
    if (bedCount !== undefined) await resizeRoom(id, data.code || room.code, beds, bedCount, conn);

    const before = { ...room, bedCount: beds.filter((b) => b.status !== 'removed').length };
    await audit.record({ actorId: actor.id, action: 'room.update', entityType: 'room', entityId: id, before, after: { ...data, bedCount }, ip }, conn);
    return roomModel.findRoomWithBeds(id, conn);
  });
}

/** Grow by bringing back removed beds (then adding new ones); shrink by removing the last beds, never an occupied one. */
async function resizeRoom(roomId, roomCode, beds, bedCount, conn) {
  const byPosition = new Map(beds.map((b) => [b.position, b]));
  const surplus = beds.filter((b) => b.position > bedCount && b.status !== 'removed');
  const blocked = surplus.filter((b) => b.residentId);
  if (blocked.length) {
    throw occupiedError(blocked, `Move these residents before reducing the room to ${bedCount} beds.`);
  }
  for (const bed of surplus) await roomModel.setBedStatus(bed.id, 'removed', conn);
  for (let p = 1; p <= bedCount; p += 1) {
    const bed = byPosition.get(p);
    if (!bed) await roomModel.insertBed(roomId, p, `${roomCode}-${p}`, conn);
    else if (bed.status === 'removed') await roomModel.setBedStatus(bed.id, 'in_service', conn);
  }
}

export async function updateBed(id, data, actor, ip) {
  return withTransaction(async (conn) => {
    const bed = await roomModel.findBed(id, conn, { lock: true });
    if (!bed || bed.status === 'removed') throw ApiError.notFound('Bed not found.');
    if (data.status === 'out_of_service' && bed.occupantId) {
      const [occupant] = (await roomModel.bedsOfRoom(bed.roomId, conn)).filter((b) => b.id === id);
      throw occupiedError([occupant], 'Move the resident out of this bed before taking it out of service.');
    }
    await roomModel.updateBed(id, data, conn);
    await audit.record({ actorId: actor.id, action: 'bed.update', entityType: 'bed', entityId: id, before: { status: bed.status }, after: data, ip }, conn);
    return roomModel.findRoomWithBeds(bed.roomId, conn);
  });
}

export async function saveSettings(values, actor, ip) {
  return withTransaction(async (conn) => {
    const before = await roomModel.getSettings(conn);
    if (values.maxRooms !== undefined) {
      const openRooms = await roomModel.countOpenRooms(conn);
      if (values.maxRooms < openRooms) {
        throw ApiError.badRequest('The limit cannot be lower than the rooms already open.', [
          { field: 'maxRooms', message: `There are already ${openRooms} open rooms.` }]);
      }
    }
    if (values.licensedCapacity !== undefined) {
      const living = await roomModel.countCurrentPlacements(conn);
      if (values.licensedCapacity < living) {
        throw ApiError.badRequest('The capacity cannot be lower than the residents placed now.', [
          { field: 'licensedCapacity', message: `${living} residents have a bed now.` }]);
      }
    }
    await roomModel.saveSettings(values, actor.id, conn);
    await audit.record({ actorId: actor.id, action: 'settings.update', entityType: 'settings', before, after: values, ip }, conn);
    return roomModel.getSettings(conn);
  });
}

// ---------- Placing residents ----------

/**
 * Put a resident in a bed, or move them to another one. Families choose in person;
 * Office, the Head nurse or an Admin records it here. A room shared with another
 * gender needs `acknowledgeGenderMix` (a warning, not a block) and is recorded.
 */
export async function place(residentId, { bedId, note, acknowledgeGenderMix }, actor, ip) {
  try {
    return await withTransaction(async (conn) => {
      // Lock the resident row so two placements of the same person queue up.
      const [[locked]] = await conn.query('SELECT id FROM residents WHERE id = ? FOR UPDATE', [residentId]);
      if (!locked) throw ApiError.notFound('Resident not found.');
      const resident = await residentModel.findById(residentId, conn);
      if (!['active', 'hospital'].includes(resident.status)) {
        throw conflict('RESIDENT_NOT_LIVING_HERE', 'Only residents living at the center (or in hospital) can have a bed.');
      }

      const bed = await roomModel.findBed(bedId, conn, { lock: true });
      if (!bed || bed.status === 'removed') throw ApiError.notFound('Bed not found.');
      if (bed.status !== 'in_service' || bed.roomStatus !== 'open') {
        throw conflict('BED_UNAVAILABLE', 'This bed is out of service.');
      }
      if (bed.occupantId === residentId) throw conflict('ALREADY_IN_BED', 'The resident is already in this bed.');
      if (bed.occupantId) throw conflict('BED_TAKEN', 'This bed was just taken. Please choose another bed.');

      const current = await roomModel.currentPlacement(residentId, conn);
      if (!current) {
        const settings = await roomModel.getSettings(conn);
        if (await roomModel.countCurrentPlacements(conn) >= settings.licensedCapacity) {
          throw conflict('CAPACITY_FULL', `The center is at its licensed capacity of ${settings.licensedCapacity} residents.`, { licensedCapacity: settings.licensedCapacity });
        }
      }

      const others = (await roomModel.roommates(bed.roomId, residentId, conn)).filter((r) => r.gender !== resident.gender);
      if (others.length && !acknowledgeGenderMix) {
        throw conflict('GENDER_MIX', 'Residents of another gender live in this room. Confirm to place anyway.', { roommates: others });
      }

      if (current) await roomModel.endPlacement(current.id, 'moved', actor.id, conn);
      await roomModel.startPlacement({ residentId, bedId, note, genderWarning: others.length > 0, createdBy: actor.id }, conn);
      await audit.record({
        actorId: actor.id, action: current ? 'resident.transfer' : 'resident.placement', entityType: 'resident', entityId: residentId,
        before: current ? { bed: current.bedCode } : null, after: { bed: bed.code, genderWarning: others.length > 0 }, ip,
      }, conn);
      return residentModel.findById(residentId, conn);
    });
  } catch (err) {
    // Two people picked the same free bed at once: the unique key lets only one win.
    if (err?.code === 'ER_DUP_ENTRY') throw conflict('BED_TAKEN', 'This bed was just taken. Please choose another bed.');
    throw err;
  }
}

/** Free the bed and the primary nurse when a resident leaves for good (discharged, deceased or archived). */
export async function endForLeaving(residentId, reason, actor, conn) {
  await conn.query('UPDATE residents SET primary_nurse_id = NULL WHERE id = ?', [residentId]);
  const current = await roomModel.currentPlacement(residentId, conn);
  if (!current) return null;
  await roomModel.endPlacement(current.id, reason, actor.id, conn);
  return current.bedCode;
}

export async function history(residentId) {
  const resident = await residentModel.findById(residentId);
  if (!resident) throw ApiError.notFound('Resident not found.');
  return roomModel.placementHistory(residentId);
}

function duplicateCode(err) {
  if (err?.code === 'ER_DUP_ENTRY') {
    throw ApiError.badRequest('A room with this code already exists.', [{ field: 'code', message: 'A room with this code already exists.' }]);
  }
  throw err;
}
