import { z } from 'zod';

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid ID.'),
});

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const summaryContentRule = z
  .string()
  .trim()
  .min(10, 'Summary must be at least 10 characters.')
  .max(5000, 'Summary must be at most 5000 characters.');

export const createSummarySchema = z.object({
  weekStart: z.string().refine(isValidIsoDate, 'Week start must be a valid YYYY-MM-DD date.'),
  content: summaryContentRule,
  publish: z.boolean().optional().default(false),
  // true when staff started from the AI draft (stored as source = 'ai'; staff still reviewed it)
  fromAiDraft: z.boolean().optional(),
});

export const updateSummarySchema = z
  .object({
    content: summaryContentRule.optional(),
    publish: z.boolean().optional(),
  })
  .refine((d) => d.content !== undefined || d.publish !== undefined, {
    message: 'Provide content or publish status to update.',
  });
