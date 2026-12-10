import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as auth from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  activateSchema, changePasswordSchema, forgotPasswordSchema, loginSchema, resetPasswordSchema, tokenParamSchema,
} from '../validators/auth.validator.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please wait 15 minutes and try again.' } },
});

// Reset requests: few per address, so nobody can flood someone's inbox.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Please wait 15 minutes and try again.' } },
});

router.post('/login', loginLimiter, validate({ body: loginSchema }), auth.login);
router.post('/logout', auth.logout);
router.get('/me', authenticate, auth.me);
router.get('/invites/:token', validate({ params: tokenParamSchema }), auth.checkInvite);
router.post('/activate', loginLimiter, validate({ body: activateSchema }), auth.activate);
router.post('/forgot-password', resetLimiter, validate({ body: forgotPasswordSchema }), auth.forgotPassword);
router.get('/reset/:token', validate({ params: tokenParamSchema }), auth.checkReset);
router.post('/reset-password', loginLimiter, validate({ body: resetPasswordSchema }), auth.resetPassword);
router.post('/change-password', authenticate, loginLimiter, validate({ body: changePasswordSchema }), auth.changePassword);

export default router;
