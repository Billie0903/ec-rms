import { Router } from 'express';
import * as residents from '../controllers/resident.controller.js';
import { allergyController, conditionController } from '../controllers/health.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { createResidentSchema, listResidentsQuery, reasonSchema, updateResidentSchema } from '../validators/resident.validator.js';
import { allergySchema, conditionSchema } from '../validators/health.validator.js';

const router = Router();
const can = requirePermission;

// Mounted at /residents next to the care, photo and relative routers, so each route checks its own permission.
router.use(authenticate);

router.get('/', can('residents.read'), validate({ query: listResidentsQuery }), residents.list);
router.post('/', can('residents.write'), validate({ body: createResidentSchema }), residents.create);
router.get('/:id', can('residents.read'), validate({ params: idParam }), residents.get);
router.put('/:id', can('residents.write'), validate({ params: idParam, body: updateResidentSchema }), residents.update);

router.post('/:id/archive-requests', can('archive.request'), validate({ params: idParam, body: reasonSchema }), residents.requestArchive);
router.post('/:id/archive', can('residents.archive'), validate({ params: idParam, body: reasonSchema }), residents.archive);
router.post('/:id/restore', can('residents.archive'), validate({ params: idParam }), residents.restore);

router.get('/:id/allergies', can('allergies.read'), validate({ params: idParam }), allergyController.list);
router.post('/:id/allergies', can('allergies.write'), validate({ params: idParam, body: allergySchema }), allergyController.create);
router.get('/:id/conditions', can('conditions.read'), validate({ params: idParam }), conditionController.list);
router.post('/:id/conditions', can('conditions.write'), validate({ params: idParam, body: conditionSchema }), conditionController.create);

export default router;
