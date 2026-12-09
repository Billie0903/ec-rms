import { Router } from 'express';
import * as summaryController from '../controllers/summary.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createSummarySchema, idParamSchema, updateSummarySchema } from '../validators/summary.validator.js';

const read = [authenticate, requirePermission('summaries.read')];
const write = [authenticate, requirePermission('summaries.write')];

export const residentSummaryRoutes = Router({ mergeParams: true });
residentSummaryRoutes.get('/:id/summaries', ...read, validate({ params: idParamSchema }), summaryController.list);
residentSummaryRoutes.post('/:id/summaries', ...write, validate({ params: idParamSchema, body: createSummarySchema }), summaryController.create);

export const summaryRoutes = Router();
summaryRoutes.use(...write);
summaryRoutes.put('/:id', validate({ params: idParamSchema, body: updateSummarySchema }), summaryController.update);
