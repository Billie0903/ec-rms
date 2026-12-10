import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import * as notificationModel from '../models/notification.model.js';
import * as audit from './audit.service.js';
import { sendNotificationEmail } from './mail.service.js';
import { assertEditableResident, assertResident } from './health.service.js';

/*
 * Keeping families informed (see docs/SPEC.md, "Notifications").
 * - Emergencies: staff PHONE the family first (call log); the app adds a bell
 *   notification and an email that only say "please call the center".
 * - Same-day news: a staff message on the bell plus an email that only says "please sign in".
 * - Routine (weekly summary, new photos): bell only.
 * Emails and titles never carry a diagnosis, medicine name or vital sign.
 */

/** Which relatives get each kind. Staff messages choose 'all' or 'full'. */
const AUDIENCE_FOR_KIND = { urgent: 'urgent', summary: 'all', photos: 'photos' };
/** Kinds that also send the "please sign in / please call" email right away. */
const EMAILED_KINDS = ['urgent', 'update'];
const PHOTO_QUIET_HOURS = 6;

const residentLabel = (name) => `cụ ${name}`;

async function residentName(residentId, db = pool) {
  const [rows] = await db.query('SELECT full_name AS fullName FROM residents WHERE id = ?', [residentId]);
  return rows[0]?.fullName;
}

/** Insert the notification for everyone who should get it, then email those who have an email. */
async function notify({ residentId, kind, title, body = null, audience, createdBy = null }) {
  const recipientAudience = AUDIENCE_FOR_KIND[kind] ?? audience;
  const { id, recipients } = await withTransaction(async (conn) => {
    const people = await notificationModel.recipientsFor(residentId, recipientAudience, conn);
    const newId = await notificationModel.create(
      { residentId, kind, title, body, audience: audience ?? (recipientAudience === 'all' ? 'all' : 'full'), createdBy },
      people.map((p) => p.id), conn);
    return { id: newId, recipients: people };
  });
  // Emails go out in the background: a slow mail server must not hold up the staff member.
  const toEmail = EMAILED_KINDS.includes(kind) ? recipients.filter((p) => p.email && p.status === 'active') : [];
  if (toEmail.length) {
    emailRecipients(id, kind, toEmail).catch((err) => console.error('Notification emails failed:', err.message));
  }
  return { id, recipients: recipients.length, emailed: toEmail.length };
}

async function emailRecipients(notificationId, kind, people) {
  for (const person of people) {
    const { sent } = await sendNotificationEmail({ to: person.email, fullName: person.fullName, urgent: kind === 'urgent' });
    if (sent) await notificationModel.markEmailed(notificationId, person.id);
  }
}

/** Automatic notifications must never break the action that triggered them. */
async function automatic(work) {
  try {
    return await work();
  } catch (err) {
    console.error('Could not create the family notification:', err.message);
    return null;
  }
}

// ---------- Automatic notifications ----------

/** Status changed to hospital. The staff member is asked to phone the family as well. */
export function residentWentToHospital(residentId) {
  return automatic(async () => notify({
    residentId, kind: 'urgent',
    title: `Có thông tin quan trọng về ${residentLabel(await residentName(residentId))}`,
    body: `Vui lòng gọi trung tâm${env.centerPhone ? ` theo số ${env.centerPhone}` : ''} để biết thêm chi tiết.`,
  }));
}

export function summaryPublished(residentId) {
  return automatic(async () => notify({
    residentId, kind: 'summary',
    title: `Có bản tóm tắt tuần mới về ${residentLabel(await residentName(residentId))}`,
  }));
}

/** New photo updates: at most one bell every few hours, however many photos were posted. */
export function photosPosted(residentId) {
  return automatic(async () => {
    if (await notificationModel.sentRecently(residentId, 'photos', PHOTO_QUIET_HOURS)) return null;
    return notify({ residentId, kind: 'photos', title: `Có ảnh mới của ${residentLabel(await residentName(residentId))}` });
  });
}

// ---------- Staff ----------

/** A message staff write to a resident's family ("Thông báo cho gia đình"). */
export async function send(residentId, { kind, title, body, audience }, actor, ip) {
  await assertEditableResident(residentId);
  const result = await notify({ residentId, kind, title, body, audience: kind === 'urgent' ? undefined : audience, createdBy: actor.id });
  await audit.record({ actorId: actor.id, action: 'notification.send', entityType: 'resident', entityId: Number(residentId),
    after: { notificationId: result.id, kind, recipients: result.recipients }, ip });
  return result;
}

export async function listForResident(residentId) {
  await assertResident(residentId);
  return notificationModel.listForResident(residentId);
}

// ---------- A person's own inbox ----------

export async function inbox(user, { page, pageSize, unread }) {
  const { rows, total } = await notificationModel.listForUser(user.id, { unreadOnly: unread, limit: pageSize, offset: (page - 1) * pageSize });
  const unreadCount = await notificationModel.unreadCount(user.id);
  return { rows, meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), unread: unreadCount } };
}

export async function unreadCount(user) {
  return { unread: await notificationModel.unreadCount(user.id) };
}

export async function markRead(id, user) {
  // 404 for someone else's notification: don't reveal that it exists.
  if (!(await notificationModel.markRead(id, user.id))) throw ApiError.notFound('Notification not found.');
  return unreadCount(user);
}

export async function markAllRead(user) {
  await notificationModel.markAllRead(user.id);
  return { unread: 0 };
}
