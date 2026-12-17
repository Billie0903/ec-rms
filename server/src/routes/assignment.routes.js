import { Router } from 'express';
import * as assignments from '../controllers/assignment.controller.js';
import { authenticate, requirePermission as can } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { assignSchema, bulkAssignSchema } from '../validators/assignment.validator.js';

/** GET /assignments: nurses and residents for the Head nurse's assignment screen. */
export const assignmentRoutes = Router();
assignmentRoutes.get('/', authenticate, can('assignments.manage'), assignments.overview);

/** PUT /assignments: give several residents the same primary nurse. */
assignmentRoutes.put('/', authenticate, can('assignments.manage'), validate({ body: bulkAssignSchema }), assignments.assignMany);

/** GET /assignments/nurses: the nurse list for filters, for all staff. */
assignmentRoutes.get('/nurses', authenticate, can('residents.read'), assignments.nurses);

/** PUT /residents/:id/primary-nurse and PUT /rooms/:id/primary-nurse (mounted next to the other routers). */
export const residentNurseRoutes = Router();
residentNurseRoutes.put('/:id/primary-nurse', authenticate, can('assignments.manage'), validate({ params: idParam, body: assignSchema }), assignments.assignResident);

export const roomNurseRoutes = Router();
roomNurseRoutes.put('/:id/primary-nurse', authenticate, can('assignments.manage'), validate({ params: idParam, body: assignSchema }), assignments.assignRoom);
