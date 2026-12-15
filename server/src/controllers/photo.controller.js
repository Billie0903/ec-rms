import * as photos from '../services/photo.service.js';
import * as userPhotos from '../services/userPhoto.service.js';
import { ApiError } from '../utils/ApiError.js';
import { created, noContent, ok } from '../utils/response.js';

export const setProfilePhoto = async (req, res) => ok(res, await photos.setProfilePhoto(req.valid.params.id, req.file, req.user, req.ip));
export const removeProfilePhoto = async (req, res) => ok(res, await photos.removeProfilePhoto(req.valid.params.id, req.user, req.ip));

export const listUpdates = async (req, res) => ok(res, await photos.listUpdates(req.valid.params.id));
export const createUpdate = async (req, res) =>
  created(res, await photos.createUpdate(req.valid.params.id, req.file, req.valid.body.caption, req.user, req.ip));
export const updateCaption = async (req, res) => ok(res, await photos.updateCaption(req.valid.params.id, req.valid.body.caption, req.user, req.ip));
export const removeUpdate = async (req, res) => { await photos.removeUpdate(req.valid.params.id, req.user, req.ip); noContent(res); };

// Private images: the browser may cache them, shared caches (proxies) may not.
const sendImage = (res, path) => new Promise((resolve, reject) => {
  res.sendFile(path, { headers: { 'Cache-Control': 'private, max-age=3600', 'Content-Type': 'image/jpeg' } },
    (err) => (err ? reject(err.code === 'ENOENT' || err.status === 404 ? ApiError.notFound('Photo file is missing.') : err) : resolve()));
});

export const serveResidentPhoto = async (req, res) => sendImage(res, await photos.residentPhotoPath(req.valid.params.id, req.user));
export const servePhotoUpdate = async (req, res) => sendImage(res, await photos.photoUpdatePath(req.valid.params.id, req.user));

// ---------- Account photos (staff and relatives) ----------
export const setMyPhoto = async (req, res) => ok(res, { user: await userPhotos.setPhoto(req.user.id, req.file, req.user, req.ip) });
export const removeMyPhoto = async (req, res) => ok(res, { user: await userPhotos.removePhoto(req.user.id, req.user, req.ip) });
export const setUserPhoto = async (req, res) => ok(res, await userPhotos.setPhoto(req.valid.params.id, req.file, req.user, req.ip));
export const removeUserPhoto = async (req, res) => ok(res, await userPhotos.removePhoto(req.valid.params.id, req.user, req.ip));
export const serveUserPhoto = async (req, res) => sendImage(res, await userPhotos.photoPath(req.valid.params.id, req.user));
