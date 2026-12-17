import { z } from 'zod';

export const assignSchema = z.object({
  nurseId: z.coerce.number().int().positive().nullable({ error: 'Choose a nurse.' }),
  acknowledgeOverTarget: z.boolean().optional().default(false),
});

export const bulkAssignSchema = assignSchema.extend({
  residentIds: z.array(z.coerce.number().int().positive()).min(1, { error: 'Choose at least one resident.' }).max(100)
    .transform((ids) => [...new Set(ids)]),
});
