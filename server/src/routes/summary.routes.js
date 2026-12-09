import { Router } from 'express';
import * as summaryController from '../controllers/summary.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createSummarySchema, idParamSchema, updateSummarySchema } from '../validators/summary.validator.js';

const staff = [authenticate, requireRole('admin', 'operator')];

export const residentSummaryRoutes = Router({ mergeParams: true });
residentSummaryRoutes.use(...staff);
residentSummaryRoutes.get('/:id/summaries', validate({ params: idParamSchema }), summaryController.list);
residentSummaryRoutes.post('/:id/summaries', validate({ params: idParamSchema, body: createSummarySchema }), summaryController.create);

export const summaryRoutes = Router();
summaryRoutes.use(...staff);
summaryRoutes.put('/:id', validate({ params: idParamSchema, body: updateSummarySchema }), summaryController.update);
