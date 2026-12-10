import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import * as callModel from '../models/call.model.js';
import * as audit from './audit.service.js';
import { assertEditableResident, assertResident } from './health.service.js';

/** The tab staff use to phone a family: who to call (emergency contacts first) and the calls so far. */
export async function overview(residentId) {
  await assertResident(residentId);
  const [contacts, calls] = await Promise.all([callModel.contactsFor(residentId), callModel.listForResident(residentId)]);
  return { contacts, calls };
}

/**
 * Log a call. For a linked relative the name and number come from their account
 * unless staff dialled another number; anyone else needs a name and number.
 */
export async function log(residentId, data, actor, ip) {
  await assertEditableResident(residentId);
  return withTransaction(async (conn) => {
    let { contactName, phone } = data;
    if (data.relativeUserId) {
      const contact = (await callModel.contactsFor(residentId, conn)).find((c) => c.userId === data.relativeUserId);
      if (!contact) throw ApiError.badRequest('This person is not linked to this resident.', [{ field: 'relativeUserId', message: 'Choose one of the relatives listed.' }]);
      contactName = contact.fullName;
      phone = phone || contact.phone;
      if (!phone) throw ApiError.badRequest('This relative has no phone number on file.', [{ field: 'phone', message: 'Enter the number you called.' }]);
    }
    const id = await callModel.create({ residentId, relativeUserId: data.relativeUserId ?? null, contactName, phone,
      reason: data.reason, outcome: data.outcome, note: data.note, calledBy: actor.id }, conn);
    // Ids and the outcome only: the note may hold health details.
    await audit.record({ actorId: actor.id, action: 'family_call.create', entityType: 'resident', entityId: Number(residentId),
      after: { callId: id, reason: data.reason, outcome: data.outcome }, ip }, conn);
    return callModel.findById(id, conn);
  });
}
