import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

const conn = {};
const model = {
  medicinesDueOn: mock.fn(), recordedOn: mock.fn(), findMedicationForDose: mock.fn(), findDose: mock.fn(), upsertDose: mock.fn(),
};
const audit = { record: mock.fn() };
const clock = { centerToday: () => '2026-12-09', dayBefore: () => '2026-12-08' };

mock.module('../src/models/dose.model.js', { exports: model });
mock.module('../src/services/audit.service.js', { exports: audit });
mock.module('../src/utils/centerTime.js', { exports: clock });
mock.module('../src/config/db.js', { exports: { pool: {}, withTransaction: async (work) => work(conn) } });

const service = await import('../src/services/dose.service.js');
const { doseSchema } = await import('../src/validators/dose.validator.js');
const actor = { id: 3 };
const metformin = { id: 4, name: 'Metformin', timesOfDay: ['07:30', '19:30'], startDate: '2026-11-01', endDate: null, active: 1, residentId: 2, residentStatus: 'active' };

function reset() {
  for (const fn of [...Object.values(model), audit.record]) fn.mock.resetCalls();
  model.findMedicationForDose.mock.mockImplementation(async () => metformin);
  model.findDose.mock.mockImplementation(async () => null);
  model.medicinesDueOn.mock.mockImplementation(async () => [
    { medicationId: 4, name: 'Metformin', timesOfDay: ['19:30', '07:30'], bedCode: 'A104-1' },
    { medicationId: 1, name: 'Amlodipine', timesOfDay: ['08:00'], bedCode: 'A101-1' },
  ]);
  model.recordedOn.mock.mockImplementation(async () => [{ medicationId: 4, time: '07:30', status: 'given' }]);
}

async function rejectsWith(promise, status) {
  await assert.rejects(promise, (err) => { assert.equal(err.status, status); return true; });
}

describe('dose checklist', () => {
  beforeEach(reset);

  it('lists one row per medicine time, in time order, with what was recorded', async () => {
    const day = await service.checklist({});
    assert.equal(day.date, '2026-12-09');
    assert.deepEqual(day.doses.map((d) => `${d.time} ${d.name}`), ['07:30 Metformin', '08:00 Amlodipine', '19:30 Metformin']);
    assert.equal(day.doses[0].record.status, 'given');
    assert.equal(day.doses[1].record, null);
    assert.deepEqual(day.summary, { total: 3, given: 1, refused: 0, missed: 0, open: 2 });
  });
});

describe('recording a dose', () => {
  beforeEach(reset);

  it('records a dose given today and audits it', async () => {
    await service.record(4, { date: '2026-12-09', time: '07:30', status: 'given' }, actor);
    assert.deepEqual(model.upsertDose.mock.calls[0].arguments[0],
      { medicationId: 4, scheduledFor: '2026-12-09 07:30:00', status: 'given', note: undefined, recordedBy: 3 });
    assert.equal(audit.record.mock.calls[0].arguments[0].action, 'dose.record');
  });

  it('audits a change to an existing dose as a correction', async () => {
    model.findDose.mock.mockImplementation(async () => ({ id: 9, status: 'missed' }));
    await service.record(4, { date: '2026-12-08', time: '19:30', status: 'given' }, actor);
    assert.equal(audit.record.mock.calls[0].arguments[0].action, 'dose.correct');
  });

  it('refuses days other than today and yesterday', async () => {
    await rejectsWith(service.record(4, { date: '2026-12-07', time: '07:30', status: 'given' }, actor), 400);
    await rejectsWith(service.record(4, { date: '2026-12-10', time: '07:30', status: 'given' }, actor), 400);
    assert.equal(model.upsertDose.mock.callCount(), 0);
  });

  it('refuses a time the medicine is not due', async () => {
    await rejectsWith(service.record(4, { date: '2026-12-09', time: '08:00', status: 'given' }, actor), 400);
  });

  it('refuses a medicine that was not running that day', async () => {
    model.findMedicationForDose.mock.mockImplementation(async () => ({ ...metformin, startDate: '2026-12-09' }));
    await rejectsWith(service.record(4, { date: '2026-12-08', time: '07:30', status: 'given' }, actor), 400);
  });

  it('refuses residents who are not at the center', async () => {
    model.findMedicationForDose.mock.mockImplementation(async () => ({ ...metformin, residentStatus: 'hospital' }));
    await rejectsWith(service.record(4, { date: '2026-12-09', time: '07:30', status: 'given' }, actor), 409);
  });

  it('needs a reason for refused or missed doses', () => {
    assert.equal(doseSchema.safeParse({ date: '2026-12-09', time: '07:30', status: 'refused' }).success, false);
    assert.equal(doseSchema.safeParse({ date: '2026-12-09', time: '07:30', status: 'refused', note: 'Bà không muốn uống' }).success, true);
  });
});
