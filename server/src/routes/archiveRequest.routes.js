import { Router } from 'express';
import * as requests from '../controllers/archiveRequest.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { archiveRequestsQuery, reviewArchiveRequestSchema } from '../validators/resident.validator.js';

const router = Router();
router.use(authenticate, requirePermission('residents.archive'));

router.get('/', validate({ query: archiveRequestsQuery }), requests.list);
router.patch('/:id', validate({ params: idParam, body: reviewArchiveRequestSchema }), requests.review);

export default router;
