import { Router } from 'express';
import { auditController, familyController, relativeController, userController } from '../controllers/admin.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { auditQuery, createLinkSchema, createUserSchema, listUsersQuery, updateLinkSchema, updateUserSchema } from '../validators/user.validator.js';

const adminOnly = [authenticate, requirePermission('users.manage')];
const relativesWrite = [authenticate, requirePermission('relatives.write')];

export const userRoutes = Router();
/** Office links relatives too, so it may search relative accounts (and only those). */
userRoutes.get('/relatives', ...relativesWrite, validate({ query: listUsersQuery }),
  (req, res, next) => { req.valid.query = { ...req.valid.query, role: 'relative' }; next(); }, userController.list);
/** Office can also give a relative a password reset link (to send by Zalo). */
userRoutes.post('/relatives/:id/reset-link', ...relativesWrite, validate({ params: idParam }), userController.relativeResetLink);
userRoutes.use(...adminOnly);
userRoutes.get('/', validate({ query: listUsersQuery }), userController.list);
userRoutes.post('/', validate({ body: createUserSchema }), userController.create);
userRoutes.patch('/:id', validate({ params: idParam, body: updateUserSchema }), userController.update);
userRoutes.post('/:id/resend-invite', validate({ params: idParam }), userController.resendInvite);
userRoutes.post('/:id/reset-link', validate({ params: idParam }), userController.resetLink);

/** /api/residents/:id/relatives: all staff see who is linked; Admin and Office change links. */
export const residentRelativeRoutes = Router();
residentRelativeRoutes.get('/:id/relatives', authenticate, requirePermission('relatives.read'), validate({ params: idParam }), relativeController.list);
residentRelativeRoutes.post('/:id/relatives', ...relativesWrite, validate({ params: idParam, body: createLinkSchema }), relativeController.link);

export const linkRoutes = Router();
linkRoutes.patch('/:id', ...relativesWrite, validate({ params: idParam, body: updateLinkSchema }), relativeController.update);

export const auditRoutes = Router();
auditRoutes.get('/', authenticate, requirePermission('audit.read'), validate({ query: auditQuery }), auditController.list);

export const familyRoutes = Router();
familyRoutes.use(authenticate, requirePermission('family.read'));
familyRoutes.get('/residents', familyController.list);
familyRoutes.get('/residents/:id', validate({ params: idParam }), familyController.get);
