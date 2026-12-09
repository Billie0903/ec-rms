import { Router } from 'express';
import * as doses from '../controllers/dose.controller.js';
import { authenticate, requirePermission as can } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { checklistQuery, doseSchema } from '../validators/dose.validator.js';

/** GET /doses: the day's dose checklist (all residents, or ?nurseId=me). */
export const doseRoutes = Router();
doseRoutes.get('/', authenticate, can('doses.read'), validate({ query: checklistQuery }), doses.checklist);

/** GET /residents/:id/doses: one resident's doses for a day. */
export const residentDoseRoutes = Router();
residentDoseRoutes.get('/:id/doses', authenticate, can('doses.read'), validate({ params: idParam, query: checklistQuery }), doses.forResident);

/** POST /medications/:id/doses: record given, refused or missed. */
export const medicationDoseRoutes = Router();
medicationDoseRoutes.post('/:id/doses', authenticate, can('doses.record'), validate({ params: idParam, body: doseSchema }), doses.record);
