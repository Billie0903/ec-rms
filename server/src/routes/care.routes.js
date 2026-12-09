import { Router } from 'express';
import { careNoteController, medicationController, scheduleController, vitalsController } from '../controllers/care.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import {
  careNoteListQuery, careNoteSchema, medicationListQuery, medicationSchema,
  scheduleListQuery, scheduleSchema, vitalsListQuery, vitalsSchema,
} from '../validators/care.validator.js';

const can = requirePermission;

/** Nested under /api/residents/:id/... */
export const residentCareRoutes = Router({ mergeParams: true });
residentCareRoutes.use(authenticate);
residentCareRoutes.get('/:id/medications', can('medications.read'), validate({ params: idParam, query: medicationListQuery }), medicationController.list);
residentCareRoutes.post('/:id/medications', can('medications.write'), validate({ params: idParam, body: medicationSchema }), medicationController.create);
residentCareRoutes.get('/:id/vitals', can('care.read'), validate({ params: idParam, query: vitalsListQuery }), vitalsController.list);
residentCareRoutes.post('/:id/vitals', can('care.write'), validate({ params: idParam, body: vitalsSchema }), vitalsController.create);
residentCareRoutes.get('/:id/care-notes', can('care.read'), validate({ params: idParam, query: careNoteListQuery }), careNoteController.list);
residentCareRoutes.post('/:id/care-notes', can('care.write'), validate({ params: idParam, body: careNoteSchema }), careNoteController.create);
residentCareRoutes.get('/:id/schedules', can('care.read'), validate({ params: idParam, query: scheduleListQuery }), scheduleController.list);
residentCareRoutes.post('/:id/schedules', can('care.write'), validate({ params: idParam, body: scheduleSchema }), scheduleController.create);

/** Single records: /api/medications/:id, /api/care-notes/:id, /api/schedules/:id */
export const medicationRoutes = Router();
medicationRoutes.use(authenticate, can('medications.write'));
medicationRoutes.put('/:id', validate({ params: idParam, body: medicationSchema }), medicationController.update);
medicationRoutes.patch('/:id/stop', validate({ params: idParam }), medicationController.stop);

export const careNoteRoutes = Router();
careNoteRoutes.use(authenticate, can('care.write'));
careNoteRoutes.put('/:id', validate({ params: idParam, body: careNoteSchema }), careNoteController.update);
careNoteRoutes.delete('/:id', can('care.delete'), validate({ params: idParam }), careNoteController.remove);

export const scheduleRoutes = Router();
scheduleRoutes.use(authenticate, can('care.write'));
scheduleRoutes.put('/:id', validate({ params: idParam, body: scheduleSchema }), scheduleController.update);
scheduleRoutes.delete('/:id', validate({ params: idParam }), scheduleController.remove);
