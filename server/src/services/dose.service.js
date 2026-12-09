import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import { centerToday, dayBefore } from '../utils/centerTime.js';
import * as model from '../models/dose.model.js';
import * as audit from './audit.service.js';

/**
 * The dose checklist for one day: every time of every medicine due, with what was
 * recorded (or nothing yet). Sorted by time, then bed.
 */
export async function checklist({ date, residentId, nurseId }, db) {
  const day = date === 'yesterday' ? dayBefore(centerToday()) : date || centerToday();
  const medicines = await model.medicinesDueOn(day, { residentId, nurseId }, db);
  const recorded = await model.recordedOn(day, medicines.map((m) => m.medicationId), db);
  const byKey = new Map(recorded.map((d) => [`${d.medicationId}|${d.time}`, d]));

  const doses = [];
  for (const m of medicines) {
    for (const time of m.timesOfDay) {
      const { timesOfDay, ...medicine } = m; // eslint-disable-line no-unused-vars
      doses.push({ ...medicine, time, record: byKey.get(`${m.medicationId}|${time}`) ?? null });
    }
  }
  doses.sort((a, b) => a.time.localeCompare(b.time) || String(a.bedCode ?? '~').localeCompare(String(b.bedCode ?? '~')));
  const summary = {
    total: doses.length,
    given: doses.filter((d) => d.record?.status === 'given').length,
    refused: doses.filter((d) => d.record?.status === 'refused').length,
    missed: doses.filter((d) => d.record?.status === 'missed').length,
  };
  summary.open = summary.total - summary.given - summary.refused - summary.missed;
  return { date: day, today: centerToday(), doses, summary };
}

/**
 * Record (or correct) one dose. Only today's and yesterday's doses can be recorded,
 * at one of the medicine's own times. Refused and missed need a short note.
 */
export async function record(medicationId, { date, time, status, note }, actor, ip) {
  const today = centerToday();
  if (date !== today && date !== dayBefore(today)) {
    throw ApiError.badRequest('Only today\'s or yesterday\'s doses can be recorded.', [{ field: 'date', message: 'Only today or yesterday.' }]);
  }
  return withTransaction(async (conn) => {
    const med = await model.findMedicationForDose(medicationId, conn);
    if (!med) throw ApiError.notFound('Medicine not found.');
    if (med.residentStatus !== 'active') throw ApiError.conflict('This resident is not at the center now.');
    if (!med.timesOfDay.includes(time)) {
      throw ApiError.badRequest('This medicine is not due at that time.', [{ field: 'time', message: 'Not one of the medicine\'s times.' }]);
    }
    if (med.startDate > date || (med.endDate && med.endDate < date) || (!med.active && !med.endDate)) {
      throw ApiError.badRequest('This medicine was not due on that day.', [{ field: 'date', message: 'Not due on that day.' }]);
    }

    const scheduledFor = `${date} ${time}:00`;
    const before = await model.findDose(medicationId, scheduledFor, conn);
    await model.upsertDose({ medicationId, scheduledFor, status, note, recordedBy: actor.id }, conn);
    await audit.record({
      actorId: actor.id, action: before ? 'dose.correct' : 'dose.record', entityType: 'resident', entityId: med.residentId,
      before: before ? { status: before.status } : null, after: { medicine: med.name, scheduledFor, status }, ip,
    }, conn);
    const day = await checklist({ date, residentId: med.residentId }, conn);
    return day.doses.find((d) => d.medicationId === medicationId && d.time === time);
  });
}
