import { z } from 'zod';
import { isoDate, optionalText } from './common.js';

// Keep in sync with client/src/validation/dose.js
export const DOSE_STATUSES = ['given', 'refused', 'missed'];

export const doseSchema = z.object({
  date: isoDate,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM.'),
  status: z.enum(DOSE_STATUSES, { error: 'Choose given, refused or missed.' }),
  note: optionalText(255),
}).refine((d) => d.status === 'given' || (d.note && d.note.length >= 3), {
  path: ['note'], message: 'Say why the dose was refused or missed (at least 3 characters).',
});

export const checklistQuery = z.object({
  // A YYYY-MM-DD date, or 'yesterday' (in center time). Default: today.
  date: z.union([z.literal('yesterday'), isoDate]).optional(),
  // 'me' = residents whose primary nurse is the logged-in user
  nurseId: z.union([z.literal('me'), z.coerce.number().int().positive()]).optional(),
});
