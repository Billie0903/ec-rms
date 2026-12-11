import { withTransaction } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import * as summaryModel from '../models/summary.model.js';
import * as audit from './audit.service.js';
import { summaryPublished } from './notification.service.js';

async function assertResidentExists(residentId) {
  if (!(await summaryModel.residentExists(residentId))) {
    throw ApiError.notFound('Resident not found.');
  }
}

export async function listForResident(residentId) {
  await assertResidentExists(residentId);
  return summaryModel.listByResident(residentId);
}

export async function createForResident(residentId, actorId, { weekStart, content, publish, fromAiDraft }, ip) {
  await assertResidentExists(residentId);
  if (await summaryModel.findByResidentAndWeek(residentId, weekStart)) {
    throw ApiError.conflict('A weekly summary already exists for this week.');
  }

  const created = await withTransaction(async (conn) => {
    const id = await summaryModel.create(
      { residentId, weekStart, content, source: fromAiDraft ? 'ai' : 'staff', publish, publishedBy: actorId },
      conn,
    );
    await audit.record(
      {
        actorId,
        action: 'summary.create',
        entityType: 'weekly_summary',
        entityId: id,
        after: { residentId, weekStart, published: Boolean(publish) },
        ip,
      },
      conn,
    );
    return summaryModel.findById(id, conn);
  });
  if (publish) await summaryPublished(residentId);
  return created;
}

export async function updateSummary(summaryId, actorId, { content, publish }, ip) {
  const existing = await summaryModel.findById(summaryId);
  if (!existing) throw ApiError.notFound('Weekly summary not found.');

  const saved = await withTransaction(async (conn) => {
    await summaryModel.updateById(summaryId, { content, publish, publishedBy: actorId }, conn);
    const updated = await summaryModel.findById(summaryId, conn);
    const action = publish === true && !existing.published_at ? 'summary.publish' : 'summary.update';
    await audit.record(
      {
        actorId,
        action,
        entityType: 'weekly_summary',
        entityId: summaryId,
        before: { published: Boolean(existing.published_at) },
        after: { published: Boolean(updated.published_at) },
        ip,
      },
      conn,
    );
    return updated;
  });
  // Published for the first time: tell the family (bell only, no email).
  if (publish === true && !existing.published_at) await summaryPublished(existing.resident_id);
  return saved;
}
