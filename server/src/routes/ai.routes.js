import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as ai from '../controllers/ai.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { staffSummarySchema, weeklyDraftSchema } from '../validators/ai.validator.js';

// Each person gets a fair share of the (free) AI quota. Cached answers still count, which is fine.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => `user-${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many AI summaries this hour. Please try again later.' } },
});

/** Mounted at /ai: is the feature on? (Hides the AI buttons when it is not.) */
export const aiStatusRoutes = Router();
aiStatusRoutes.get('/status', authenticate, ai.status);

/** Mounted at /residents. */
export const residentAiRoutes = Router();
residentAiRoutes.post('/:id/ai-summary', authenticate, requirePermission('ai.staffSummary'), aiLimiter,
  validate({ params: idParam, body: staffSummarySchema }), ai.forStaff);
residentAiRoutes.post('/:id/summaries/ai-draft', authenticate, requirePermission('summaries.write'), aiLimiter,
  validate({ params: idParam, body: weeklyDraftSchema }), ai.weeklyDraft);

/** Mounted at /family/residents. */
export const familyAiRoutes = Router();
familyAiRoutes.post('/:id/ai-summary', authenticate, requirePermission('family.read'), aiLimiter, validate({ params: idParam }), ai.forRelative);
