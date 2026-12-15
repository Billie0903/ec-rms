import { ApiError } from '../utils/ApiError.js';
import * as userModel from '../models/user.model.js';
import * as audit from './audit.service.js';
import { deleteImage, filePath, saveImage } from './image.service.js';

/**
 * Optional profile photos for accounts.
 * - Anyone may set or remove their own photo; an Admin may do it for others (not for the Owner).
 * - Staff photos can be seen by every signed-in user, so families can see who looks after their parent.
 * - A relative's photo can be seen only by staff and by that relative.
 */

async function loadTarget(userId) {
  const user = await userModel.findById(userId);
  if (!user) throw ApiError.notFound('Account not found.');
  return user;
}

function assertCanEdit(target, actor) {
  if (target.id === actor.id) return;
  if (actor.role !== 'admin') throw ApiError.forbidden();
  if (target.is_owner) throw ApiError.forbidden('Only the Owner can change the Owner\'s photo.');
}

export async function setPhoto(userId, file, actor, ip) {
  const target = await loadTarget(userId);
  assertCanEdit(target, actor);
  const old = await userModel.getPhotoFile(target.id);
  const fileName = await saveImage(file.buffer, 'profile');
  try {
    await userModel.setPhotoFile(target.id, fileName);
  } catch (err) {
    await deleteImage(fileName);
    throw err;
  }
  await deleteImage(old);
  await audit.record({ actorId: actor.id, action: old ? 'user.photo_replace' : 'user.photo_add', entityType: 'user', entityId: target.id, ip });
  return userModel.findById(target.id);
}

export async function removePhoto(userId, actor, ip) {
  const target = await loadTarget(userId);
  assertCanEdit(target, actor);
  const old = await userModel.getPhotoFile(target.id);
  if (!old) throw ApiError.notFound('This account has no photo.');
  await userModel.setPhotoFile(target.id, null);
  await deleteImage(old);
  await audit.record({ actorId: actor.id, action: 'user.photo_remove', entityType: 'user', entityId: target.id, ip });
  return userModel.findById(target.id);
}

/** Path of a user's photo, if the viewer may see it. 404 (not 403) so nobody can probe accounts. */
export async function photoPath(userId, viewer) {
  const target = await userModel.findById(userId);
  const allowed = target && (target.role !== 'relative' || viewer.role !== 'relative' || viewer.id === target.id);
  const fileName = allowed ? await userModel.getPhotoFile(target.id) : null;
  if (!fileName) throw ApiError.notFound('Photo not found.');
  return filePath(fileName);
}
