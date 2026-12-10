import { z } from 'zod';

export const assignSchema = z.object({
  nurseId: z.coerce.number().int().positive().nullable({ error: 'Choose a nurse.' }),
  acknowledgeOverTarget: z.boolean().optional().default(false),
});
