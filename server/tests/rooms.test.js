import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

// The fake connection answers the "lock the resident row" query.
const conn = { query: mock.fn(async () => [[{ id: 1 }]]) };
const room = {
  getSettings: mock.fn(), countOpenRooms: mock.fn(), countCurrentPlacements: mock.fn(),
  findBed: mock.fn(), currentPlacement: mock.fn(), roommates: mock.fn(),
  startPlacement: mock.fn(), endPlacement: mock.fn(),
  createRoom: mock.fn(), insertBed: mock.fn(), findRoomWithBeds: mock.fn(),
  findRoom: mock.fn(), bedsOfRoom: mock.fn(), updateRoom: mock.fn(async () => {}), renameBeds: mock.fn(), setBedStatus: mock.fn(),
};
const resident = { findById: mock.fn() };

mock.module('../src/models/room.model.js', { exports: room });
mock.module('../src/models/resident.model.js', { exports: resident });
mock.module('../src/services/audit.service.js', { exports: { record: mock.fn() } });
mock.module('../src/config/db.js', { exports: { pool: {}, withTransaction: async (work) => work(conn) } });

const service = await import('../src/services/room.service.js');
const { createRoomSchema, placementSchema } = await import('../src/validators/room.validator.js');

const actor = { id: 9 };
const man = { id: 1, status: 'active', gender: 'male' };
const freeBed = { id: 16, code: 'A104-3', status: 'in_service', roomId: 4, roomStatus: 'open', occupantId: null };

function reset() {
  for (const fn of [...Object.values(room), resident.findById]) fn.mock.resetCalls();
  room.getSettings.mock.mockImplementation(async () => ({ maxRooms: 21, licensedCapacity: 75 }));
  room.countOpenRooms.mock.mockImplementation(async () => 13);
  room.countCurrentPlacements.mock.mockImplementation(async () => 7);
  room.findBed.mock.mockImplementation(async () => ({ ...freeBed }));
  room.currentPlacement.mock.mockImplementation(async () => null);
  room.roommates.mock.mockImplementation(async () => []);
  resident.findById.mock.mockImplementation(async () => ({ ...man }));
}

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (err) => { assert.equal(err.code, code); return true; });
}

describe('room validation', () => {
  it('upper-cases the code and allows 0 to 8 beds', () => {
    assert.equal(createRoomSchema.parse({ code: 'a205', roomType: 'standard', bedCount: 0 }).code, 'A205');
    assert.equal(createRoomSchema.safeParse({ code: 'A205', roomType: 'standard', bedCount: 9 }).success, false);
    assert.equal(createRoomSchema.safeParse({ code: 'A 205', roomType: 'standard', bedCount: 2 }).success, false);
  });

  it('needs a bed to place a resident', () => {
    assert.equal(placementSchema.safeParse({}).success, false);
    assert.equal(placementSchema.parse({ bedId: '16' }).acknowledgeGenderMix, false);
  });
});

describe('placing a resident', () => {
  beforeEach(reset);

  it('places a resident in a free bed', async () => {
    await service.place(1, { bedId: 16 }, actor);
    assert.equal(room.startPlacement.mock.callCount(), 1);
    assert.equal(room.startPlacement.mock.calls[0].arguments[0].genderWarning, false);
  });

  it('warns before mixing genders, then records the warning once confirmed', async () => {
    room.roommates.mock.mockImplementation(async () => [{ id: 2, fullName: 'Trần Thị Bình', gender: 'female' }]);
    await rejectsWith(service.place(1, { bedId: 16 }, actor), 'GENDER_MIX');
    assert.equal(room.startPlacement.mock.callCount(), 0);

    await service.place(1, { bedId: 16, acknowledgeGenderMix: true }, actor);
    assert.equal(room.startPlacement.mock.calls[0].arguments[0].genderWarning, true);
  });

  it('refuses a bed someone else has', async () => {
    room.findBed.mock.mockImplementation(async () => ({ ...freeBed, occupantId: 2 }));
    await rejectsWith(service.place(1, { bedId: 16 }, actor), 'BED_TAKEN');
  });

  it('turns a lost race on the unique key into BED_TAKEN', async () => {
    room.startPlacement.mock.mockImplementationOnce(async () => { throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }); });
    await rejectsWith(service.place(1, { bedId: 16 }, actor), 'BED_TAKEN');
  });

  it('never offers an out-of-service bed', async () => {
    room.findBed.mock.mockImplementation(async () => ({ ...freeBed, status: 'out_of_service' }));
    await rejectsWith(service.place(1, { bedId: 16 }, actor), 'BED_UNAVAILABLE');
  });

  it('stops new placements at the licensed capacity', async () => {
    room.countCurrentPlacements.mock.mockImplementation(async () => 75);
    await rejectsWith(service.place(1, { bedId: 16 }, actor), 'CAPACITY_FULL');
  });

  it('moves a resident by ending the old placement as "moved"', async () => {
    room.countCurrentPlacements.mock.mockImplementation(async () => 75); // a move adds nobody
    room.currentPlacement.mock.mockImplementation(async () => ({ id: 3, bedCode: 'A101-1' }));
    await service.place(1, { bedId: 16 }, actor);
    assert.deepEqual(room.endPlacement.mock.calls[0].arguments.slice(0, 3), [3, 'moved', 9]);
  });

  it('gives no bed to a discharged resident', async () => {
    resident.findById.mock.mockImplementation(async () => ({ ...man, status: 'discharged' }));
    await rejectsWith(service.place(1, { bedId: 16 }, actor), 'RESIDENT_NOT_LIVING_HERE');
  });
});

describe('room setup', () => {
  beforeEach(reset);

  it('refuses a room over the limit', async () => {
    room.countOpenRooms.mock.mockImplementation(async () => 21);
    await rejectsWith(service.createRoom({ code: 'B101', roomType: 'standard', bedCount: 2 }, actor), 'ROOM_LIMIT');
  });

  it('creates the beds with codes like B101-1', async () => {
    room.createRoom.mock.mockImplementation(async () => 50);
    await service.createRoom({ code: 'B101', roomType: 'standard', bedCount: 2 }, actor);
    assert.deepEqual(room.insertBed.mock.calls.map((c) => c.arguments.slice(0, 3)), [[50, 1, 'B101-1'], [50, 2, 'B101-2']]);
  });

  it('will not shrink a room past an occupied bed, and names who to move', async () => {
    room.findRoom.mock.mockImplementation(async () => ({ id: 2, code: 'A101', status: 'open' }));
    room.bedsOfRoom.mock.mockImplementation(async () => [
      { id: 1, position: 1, code: 'A101-1', status: 'in_service', residentId: null },
      { id: 2, position: 2, code: 'A101-2', status: 'in_service', residentId: 5, residentName: 'Hoàng Văn Em' },
    ]);
    await assert.rejects(service.updateRoom(2, { bedCount: 1 }, actor), (err) => {
      assert.equal(err.code, 'BED_OCCUPIED');
      assert.equal(err.details.residents[0].fullName, 'Hoàng Văn Em');
      return true;
    });
  });

  it('grows a room by bringing removed beds back first', async () => {
    room.findRoom.mock.mockImplementation(async () => ({ id: 2, code: 'A101', status: 'open' }));
    room.bedsOfRoom.mock.mockImplementation(async () => [
      { id: 1, position: 1, code: 'A101-1', status: 'in_service' },
      { id: 2, position: 2, code: 'A101-2', status: 'removed' },
    ]);
    await service.updateRoom(2, { bedCount: 3 }, actor);
    assert.deepEqual(room.setBedStatus.mock.calls[0].arguments.slice(0, 2), [2, 'in_service']);
    assert.deepEqual(room.insertBed.mock.calls[0].arguments.slice(0, 3), [2, 3, 'A101-3']);
  });
});
