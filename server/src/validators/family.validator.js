import { z } from 'zod';
import { optionalText } from './common.js';

// Keep in sync with client/src/validation/family.js
export const NOTIFICATION_KINDS = ['update', 'urgent'];
export const CALL_REASONS = ['hospital', 'fall', 'health_change', 'death', 'routine', 'other'];
export const CALL_OUTCOMES = ['reached', 'no_answer', 'busy', 'wrong_number', 'left_message'];

/** A message staff send to a resident's family. */
export const sendNotificationSchema = z.object({
  kind: z.enum(NOTIFICATION_KINDS, { error: 'Choose a normal or an urgent notification.' }).default('update'),
  title: z.string({ error: 'Enter a title.' }).trim().min(5, 'The title needs at least 5 characters.').max(150, 'The title can be at most 150 characters.'),
  body: optionalText(1000),
  audience: z.enum(['all', 'full'], { error: 'Choose who receives it.' }).default('all'),
});

/** Any number staff actually dialled: mobile, landline or overseas. Spaces and dots are removed. */
const dialledPhone = z.string({ error: 'Enter the phone number.' })
  .transform((v) => v.replace(/[\s.()-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{6,15}$/, 'Enter a valid phone number.'));

export const logCallSchema = z.object({
  relativeUserId: z.coerce.number().int().positive().nullable().optional(),
  contactName: optionalText(100),
  phone: z.preprocess((v) => (v === '' ? undefined : v), dialledPhone.optional()),
  reason: z.enum(CALL_REASONS, { error: 'Choose why you called.' }),
  outcome: z.enum(CALL_OUTCOMES, { error: 'Choose how the call went.' }),
  note: optionalText(500),
}).refine((d) => d.relativeUserId || (d.contactName && d.phone), {
  path: ['contactName'], message: 'Choose a relative, or enter the name and number you called.',
});

export const inboxQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  unread: z.preprocess((v) => v === 'true' || v === '1' || v === true, z.boolean()).default(false),
});
