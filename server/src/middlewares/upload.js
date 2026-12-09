import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

export const MAX_UPLOAD_MB = 10;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Accept one image in the form field "photo", kept in memory so sharp can
 * check and resize it before anything is written to disk.
 */
export const uploadPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 },
  fileFilter(req, file, cb) {
    if (ALLOWED.includes(file.mimetype)) cb(null, true);
    else cb(ApiError.badRequest('Only JPG, PNG or WebP images are allowed.', [{ field: 'photo', message: 'Only JPG, PNG or WebP images are allowed.' }]));
  },
}).single('photo');

export function requireFile(req, res, next) {
  if (!req.file) throw ApiError.badRequest('Choose a photo to upload.', [{ field: 'photo', message: 'Choose a photo to upload.' }]);
  next();
}
