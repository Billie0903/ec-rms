import { z } from 'zod';
import { parseIdentifier } from '../utils/contact.js';

// Keep these rules in sync with client/src/validation/auth.js
export const passwordRule = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/[0-9]/, 'Password must contain a number.');

/** An email or a Vietnamese phone number, parsed to { email } or { phone }. */
const identifierRule = z.string().max(255).transform((v, ctx) => parseIdentifier(v)
  ?? (ctx.addIssue({ code: 'custom', message: 'Enter your email or phone number.' }), z.NEVER));

// `email` is still accepted from older clients.
export const loginSchema = z.preprocess(
  (b) => (b && typeof b === 'object' && b.identifier === undefined ? { ...b, identifier: b.email } : b),
  z.object({
    identifier: identifierRule,
    password: z.string().min(1, 'Enter your password.'),
  }),
);

export const forgotPasswordSchema = z.object({ identifier: identifierRule });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20, 'This link is not valid.'),
    password: passwordRule,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });

export const activateSchema = z
  .object({
    token: z.string().min(20, 'This activation link is not valid.'),
    password: passwordRule,
    confirmPassword: z.string(),
    acceptPrivacy: z.literal(true, { error: 'You must accept the privacy notice to continue.' }),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });

export const tokenParamSchema = z.object({ token: z.string().min(20, 'This activation link is not valid.') });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: passwordRule,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ['newPassword'],
    message: 'New password must be different from your current password.',
  });
