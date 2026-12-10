import multer from 'multer';
import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';
import { isProduction } from '../config/env.js';
import { MAX_UPLOAD_MB } from './upload.js';

export function notFoundHandler(req, res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} does not exist.`));
}

// Central error handler: every error leaves the API in the same shape.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    err = ApiError.badRequest('Some fields are invalid.', formatZodIssues(err));
  }

  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? `The photo is too large. The limit is ${MAX_UPLOAD_MB} MB.` : 'The upload could not be read. Send one photo in the "photo" field.';
    err = ApiError.badRequest(message, [{ field: 'photo', message }]);
  }

  if (err?.code === 'ER_DUP_ENTRY') {
    const field = /uq_users_email/.test(err.message) ? 'email' : /uq_users_phone/.test(err.message) ? 'phone' : null;
    err = field
      ? new ApiError(409, field === 'email' ? 'EMAIL_TAKEN' : 'PHONE_TAKEN', `This ${field === 'email' ? 'email' : 'phone number'} is already used by another account.`,
        [{ field, message: 'Already used by another account.' }])
      : ApiError.conflict('This record already exists.');
  }

  if (err?.type === 'entity.parse.failed') {
    err = ApiError.badRequest('Request body is not valid JSON.');
  }

  if (!(err instanceof ApiError)) {
    console.error(err);
    err = new ApiError(500, 'INTERNAL_ERROR', isProduction ? 'Something went wrong. Please try again.' : err.message);
  }

  const body = { success: false, error: { code: err.code, message: err.message } };
  if (err.details) body.error.details = err.details;
  res.status(err.status).json(body);
}

export function formatZodIssues(zodError) {
  return zodError.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
}
