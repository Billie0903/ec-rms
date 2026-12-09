import { Router } from 'express';
import * as photos from '../controllers/photo.controller.js';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { requireFile, uploadPhoto } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { captionSchema } from '../validators/photo.validator.js';

const read = [authenticate, requirePermission('photos.read')];
const write = [authenticate, requirePermission('photos.write')];

/** Nested under /api/residents/:id/... (staff only). Uploads are multipart/form-data with the file in "photo". */
export const residentPhotoRoutes = Router();
residentPhotoRoutes.put('/:id/photo', ...write, validate({ params: idParam }), uploadPhoto, requireFile, photos.setProfilePhoto);
residentPhotoRoutes.delete('/:id/photo', ...write, validate({ params: idParam }), photos.removeProfilePhoto);
residentPhotoRoutes.get('/:id/photo-updates', ...read, validate({ params: idParam }), photos.listUpdates);
residentPhotoRoutes.post('/:id/photo-updates', ...write, validate({ params: idParam }), uploadPhoto, requireFile,
  validate({ body: captionSchema }), photos.createUpdate);

/** /api/photo-updates/:id: the poster or an Admin can edit the caption or delete. */
export const photoUpdateRoutes = Router();
photoUpdateRoutes.use(...write);
photoUpdateRoutes.patch('/:id', validate({ params: idParam, body: captionSchema }), photos.updateCaption);
photoUpdateRoutes.delete('/:id', validate({ params: idParam }), photos.removeUpdate);

/**
 * /api/files/...: the only way to get an image. Staff see all; a relative needs an
 * active link (profile photo) or full access + photo consent (photo updates).
 */
export const fileRoutes = Router();
fileRoutes.use(authenticate);
fileRoutes.get('/residents/:id/photo', validate({ params: idParam }), photos.serveResidentPhoto);
fileRoutes.get('/photo-updates/:id', validate({ params: idParam }), photos.servePhotoUpdate);
