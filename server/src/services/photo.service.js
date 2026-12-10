import { ApiError } from '../utils/ApiError.js';
import { photoUpdateUrl } from '../utils/photoUrls.js';
import * as photos from '../models/photo.model.js';
import * as relativeModel from '../models/relative.model.js';
import * as residentModel from '../models/resident.model.js';
import { photosPosted } from './notification.service.js';
import * as audit from './audit.service.js';
import { assertEditableResident, assertResident } from './health.service.js';
import { deleteImage, filePath, saveImage } from './image.service.js';

import { can } from '../config/permissions.js';
const withUrl = ({ fileName, ...p }) => ({ ...p, url: photoUpdateUrl(p.id) }); // eslint-disable-line no-unused-vars

// ---------- Profile photo ----------

export async function setProfilePhoto(residentId, file, actor, ip) {
  await assertEditableResident(residentId);
  const old = await photos.getResidentPhotoFile(residentId);
  const fileName = await saveImage(file.buffer, 'profile');
  try {
    await photos.setResidentPhotoFile(residentId, fileName);
  } catch (err) {
    await deleteImage(fileName);
    throw err;
  }
  await deleteImage(old);
  await audit.record({ actorId: actor.id, action: old ? 'resident.photo_replace' : 'resident.photo_add', entityType: 'resident', entityId: Number(residentId), ip });
  return residentModel.findById(residentId);
}

export async function removeProfilePhoto(residentId, actor, ip) {
  await assertEditableResident(residentId);
  const old = await photos.getResidentPhotoFile(residentId);
  if (!old) throw ApiError.notFound('This resident has no photo.');
  await photos.setResidentPhotoFile(residentId, null);
  await deleteImage(old);
  await audit.record({ actorId: actor.id, action: 'resident.photo_remove', entityType: 'resident', entityId: Number(residentId), ip });
  return residentModel.findById(residentId);
}

// ---------- Photo updates (staff side) ----------

export async function listUpdates(residentId) {
  await assertResident(residentId);
  return (await photos.listForResident(residentId)).map(withUrl);
}

export async function createUpdate(residentId, file, caption, actor, ip) {
  await assertEditableResident(residentId);
  const fileName = await saveImage(file.buffer, 'update');
  let id;
  try {
    id = await photos.create(residentId, fileName, caption, actor.id);
  } catch (err) {
    await deleteImage(fileName);
    throw err;
  }
  await audit.record({ actorId: actor.id, action: 'photo_update.create', entityType: 'photo_update', entityId: id, after: { residentId: Number(residentId) }, ip });
  await photosPosted(residentId);
  return withUrl(await photos.findById(id));
}

async function loadEditable(id, actor) {
  const p = await photos.findById(id);
  if (!p) throw ApiError.notFound('Photo not found.');
  await assertEditableResident(p.residentId);
  if (actor.role !== 'admin' && p.postedBy !== actor.id) throw ApiError.forbidden('Only the person who posted this photo or an Admin can change it.');
  return p;
}

export async function updateCaption(id, caption, actor, ip) {
  await loadEditable(id, actor);
  await photos.updateCaption(id, caption);
  await audit.record({ actorId: actor.id, action: 'photo_update.update', entityType: 'photo_update', entityId: id, ip });
  return withUrl(await photos.findById(id));
}

export async function removeUpdate(id, actor, ip) {
  const p = await loadEditable(id, actor);
  await photos.remove(id);
  await deleteImage(p.fileName);
  await audit.record({ actorId: actor.id, action: 'photo_update.delete', entityType: 'photo_update', entityId: id, before: { residentId: p.residentId }, ip });
}

// ---------- Family view ----------

/** Photo updates a relative may see: needs full access AND photo consent on their link. */
export async function updatesForRelative(residentId, link) {
  if (link.accessLevel !== 'full' || !link.photoConsent) return null;
  return (await photos.listForResident(residentId, 30)).map(({ id, caption, createdAt }) => ({ id, caption, createdAt, url: photoUpdateUrl(id) }));
}

// ---------- Serving files (GET /api/files/...) ----------
// 404 rather than 403 everywhere, so nobody can probe which photos exist.

export async function residentPhotoPath(residentId, user) {
  if (!can(user.role, 'residents.read')) {
    const link = await relativeModel.findActiveLink(residentId, user.id);
    if (!link) throw ApiError.notFound();
  }
  const fileName = await photos.getResidentPhotoFile(residentId);
  if (!fileName) throw ApiError.notFound();
  return filePath(fileName);
}

export async function photoUpdatePath(id, user) {
  const p = await photos.findById(id);
  if (!p) throw ApiError.notFound();
  if (can(user.role, 'residents.read') && !can(user.role, 'photos.read')) throw ApiError.notFound(); // Office
  if (!can(user.role, 'photos.read')) {
    const link = await relativeModel.findActiveLink(p.residentId, user.id);
    if (!link || link.accessLevel !== 'full' || !link.photoConsent) throw ApiError.notFound();
  }
  return filePath(p.fileName);
}
