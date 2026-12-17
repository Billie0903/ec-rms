import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

const conn = { query: mock.fn(async () => [[{ id: 1 }]]) };
const model = {
  listNurses: mock.fn(), findNurse: mock.fn(), countForNurse: mock.fn(), listLivingResidents: mock.fn(),
  livingResidentsInRoom: mock.fn(), livingResidentsByIds: mock.fn(), setPrimaryNurse: mock.fn(),
};
const roomModel = { getSettings: mock.fn(), findRoom: mock.fn() };
const residentModel = { findById: mock.fn() };

mock.module('../src/models/assignment.model.js', { exports: model });
mock.module('../src/models/room.model.js', { exports: roomModel });
mock.module('../src/models/resident.model.js', { exports: residentModel });
mock.module('../src/services/audit.service.js', { exports: { record: mock.fn() } });
mock.module('../src/config/db.js', { exports: { pool: {}, withTransaction: async (work) => work(conn) } });

const service = await import('../src/services/assignment.service.js');
const actor = { id: 2 };
const hang = { id: 3, fullName: 'Hang', role: 'nurse' };

function reset() {
  for (const fn of [...Object.values(model), residentModel.findById]) fn.mock.resetCalls();
  roomModel.getSettings.mock.mockImplementation(async () => ({ nurseTarget: 8 }));
  roomModel.findRoom.mock.mockImplementation(async () => ({ id: 2, code: 'A101' }));
  model.findNurse.mock.mockImplementation(async () => hang);
  model.countForNurse.mock.mockImplementation(async () => 3);
  residentModel.findById.mock.mockImplementation(async () => ({ id: 1, status: 'active', primaryNurseId: null }));
}

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (err) => { assert.equal(err.code, code); return true; });
}

describe('assigning a primary nurse', () => {
  beforeEach(reset);

  it('assigns a nurse under the target', async () => {
    await service.assignResident(1, { nurseId: 3 }, actor);
    assert.deepEqual(model.setPrimaryNurse.mock.calls[0].arguments.slice(0, 2), [[1], 3]);
  });

  it('warns before a 9th resident, then allows it once confirmed', async () => {
    model.countForNurse.mock.mockImplementation(async () => 8);
    await assert.rejects(service.assignResident(1, { nurseId: 3 }, actor), (err) => {
      assert.equal(err.code, 'OVER_TARGET');
      assert.deepEqual(err.details, { nurse: 'Hang', count: 9, target: 8 });
      return true;
    });
    assert.equal(model.setPrimaryNurse.mock.callCount(), 0);
    await service.assignResident(1, { nurseId: 3, acknowledgeOverTarget: true }, actor);
    assert.equal(model.setPrimaryNurse.mock.callCount(), 1);
  });

  it('refuses someone who is not an active nurse', async () => {
    model.findNurse.mock.mockImplementation(async () => null);
    await rejectsWith(service.assignResident(1, { nurseId: 9 }, actor), 'VALIDATION_ERROR');
  });

  it('can clear the primary nurse', async () => {
    residentModel.findById.mock.mockImplementation(async () => ({ id: 1, status: 'active', primaryNurseId: 3 }));
    await service.assignResident(1, { nurseId: null }, actor);
    assert.deepEqual(model.setPrimaryNurse.mock.calls[0].arguments.slice(0, 2), [[1], null]);
  });

  it('gives no nurse to a resident who has left', async () => {
    residentModel.findById.mock.mockImplementation(async () => ({ id: 1, status: 'discharged' }));
    await rejectsWith(service.assignResident(1, { nurseId: 3 }, actor), 'RESIDENT_NOT_LIVING_HERE');
  });

  it('counts a whole room against the target, skipping residents she already has', async () => {
    model.countForNurse.mock.mockImplementation(async () => 6);
    model.livingResidentsInRoom.mock.mockImplementation(async () => [
      { id: 1, primaryNurseId: 3 }, { id: 5, primaryNurseId: null }, { id: 9, primaryNurseId: 2 }, { id: 10, primaryNurseId: null },
    ]);
    // 6 now + 3 new = 9 > 8
    await rejectsWith(service.assignRoom(2, { nurseId: 3 }, actor), 'OVER_TARGET');
    const result = await service.assignRoom(2, { nurseId: 3, acknowledgeOverTarget: true }, actor);
    assert.equal(result.changed, 3);
    assert.deepEqual(model.setPrimaryNurse.mock.calls[0].arguments[0], [5, 9, 10]);
  });

  it('assigns several chosen residents at once, skipping those she already has', async () => {
    model.livingResidentsByIds.mock.mockImplementation(async () => [{ id: 1, primaryNurseId: 3 }, { id: 4, primaryNurseId: null }, { id: 7, primaryNurseId: 2 }]);
    const result = await service.assignMany({ residentIds: [1, 4, 7], nurseId: 3 }, actor);
    assert.equal(result.changed, 2);
    assert.deepEqual(model.setPrimaryNurse.mock.calls[0].arguments.slice(0, 2), [[4, 7], 3]);
  });

  it('warns when a bulk assignment would go over the target', async () => {
    model.countForNurse.mock.mockImplementation(async () => 7);
    model.livingResidentsByIds.mock.mockImplementation(async () => [{ id: 4, primaryNurseId: null }, { id: 7, primaryNurseId: null }]);
    await rejectsWith(service.assignMany({ residentIds: [4, 7], nurseId: 3 }, actor), 'OVER_TARGET');
    assert.equal(model.setPrimaryNurse.mock.callCount(), 0);
  });

  it('changes nothing when every chosen resident already has that nurse', async () => {
    model.livingResidentsByIds.mock.mockImplementation(async () => [{ id: 1, primaryNurseId: 3 }]);
    assert.deepEqual(await service.assignMany({ residentIds: [1], nurseId: 3 }, actor), { changed: 0 });
    assert.equal(model.setPrimaryNurse.mock.callCount(), 0);
  });
});
