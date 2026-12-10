import { z } from 'zod';
import { optionalText } from './common.js';
import { ROLES } from '../config/permissions.js';
import { normalizePhone } from '../utils/contact.js';

export { ROLES };

const blankToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** Optional phone, stored as 0xxxxxxxxx. '' or null clears it. */
export const phoneRule = z.preprocess(blankToNull, z.string()
  .transform((v, ctx) => normalizePhone(v) ?? (ctx.addIssue({ code: 'custom', message: 'Enter a valid Vietnamese phone number.' }), z.NEVER))
  .nullable().optional());

/** Optional email. '' or null clears it. */
export const emailRule = z.preprocess(blankToNull,
  z.string().trim().toLowerCase().email('Enter a valid email address.').max(255).nullable().optional());

export const newUserFields = {
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  email: emailRule,
  phone: phoneRule,
};

/** Everyone signs in with an email or a phone number; relatives always with a phone number. */
const contactRule = (d) => {
  if (d.role === 'relative' && !d.phone) return { path: ['phone'], message: 'A relative needs a phone number to sign in.' };
  if (!d.email && !d.phone) return { path: ['email'], message: 'Enter an email or a phone number.' };
  return null;
};
const withContactRule = (schema) => schema.superRefine((d, ctx) => {
  const problem = contactRule(d);
  if (problem) ctx.addIssue({ code: 'custom', ...problem });
});

export const createUserSchema = withContactRule(z.object({ ...newUserFields, role: z.enum(ROLES, { error: 'Choose a role.' }) }));

export const updateUserSchema = z.object({
  fullName: newUserFields.fullName.optional(),
  email: emailRule,
  phone: phoneRule,
  role: z.enum(ROLES).optional(),
  status: z.enum(['active', 'disabled', 'invited']).optional(),
});

export const listUsersQuery = z.object({
  role: z.enum(ROLES).optional(),
  q: z.string().trim().max(100).optional().default(''),
});

const linkFields = {
  relationship: z.string().trim().min(2, 'Relationship must be at least 2 characters.').max(50),
  accessLevel: z.enum(['full', 'basic']).default('basic'),
  photoConsent: z.boolean().default(false),
  isEmergencyContact: z.boolean().default(false),
  isLegalGuardian: z.boolean().default(false),
  consentNote: optionalText(255),
};

/** Link an existing relative account, or create a new one in the same step. */
export const createLinkSchema = z.object({
  relativeUserId: z.coerce.number().int().positive().optional(),
  newRelative: withContactRule(z.object(newUserFields).transform((d) => ({ ...d, role: 'relative' }))).optional(),
  consentConfirmed: z.literal(true, { error: 'Confirm that consent has been recorded.' }),
  ...linkFields,
}).refine((d) => Boolean(d.relativeUserId) !== Boolean(d.newRelative), {
  path: ['relativeUserId'], message: 'Choose an existing relative or enter a new one.',
});

export const updateLinkSchema = z.object({
  relationship: linkFields.relationship.optional(),
  accessLevel: z.enum(['full', 'basic']).optional(),
  photoConsent: z.boolean().optional(),
  isEmergencyContact: z.boolean().optional(),
  isLegalGuardian: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const auditQuery = z.object({
  action: z.string().trim().max(50).optional(),
  entityType: z.string().trim().max(50).optional(),
  actorId: z.coerce.number().int().positive().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});
