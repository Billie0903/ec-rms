import { z } from 'zod';
import { isoDate } from './common.js';

export const staffSummarySchema = z.object({
  days: z.coerce.number().int().refine((d) => [7, 14, 30].includes(d), 'Choose 7, 14 or 30 days.').default(7),
});

export const weeklyDraftSchema = z.object({
  weekStart: isoDate,
});
