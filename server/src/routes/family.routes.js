import { Router } from 'express';
import * as family from '../controllers/family.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { inboxQuery, logCallSchema, sendNotificationSchema } from '../validators/family.validator.js';

/** Mounted at /residents: staff keep the family informed about one resident. */
export const residentFamilyRoutes = Router();
residentFamilyRoutes.get('/:id/notifications', authenticate, requirePermission('calls.read'), validate({ params: idParam }), family.listSent);
residentFamilyRoutes.post('/:id/notifications', authenticate, requirePermission('family.notify'),
  validate({ params: idParam, body: sendNotificationSchema }), family.sendNotification);
residentFamilyRoutes.get('/:id/calls', authenticate, requirePermission('calls.read'), validate({ params: idParam }), family.callOverview);
residentFamilyRoutes.post('/:id/calls', authenticate, requirePermission('calls.log'), validate({ params: idParam, body: logCallSchema }), family.logCall);

/** Mounted at /notifications: anyone signed in reads only their own. */
export const notificationRoutes = Router();
notificationRoutes.use(authenticate);
notificationRoutes.get('/', validate({ query: inboxQuery }), family.inbox);
notificationRoutes.get('/unread-count', family.unreadCount);
notificationRoutes.post('/read-all', family.markAllRead);
notificationRoutes.post('/:id/read', validate({ params: idParam }), family.markRead);
