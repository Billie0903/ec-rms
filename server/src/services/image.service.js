import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Resize and re-encode every upload as JPEG. Re-encoding also drops EXIF data
 * (GPS location, camera details), and anything that is not a real image fails here.
 */
const PRESETS = {
  profile: (img) => img.resize(480, 480, { fit: 'cover', position: 'attention' }),
  update: (img) => img.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }),
};

export async function saveImage(buffer, preset) {
  let output;
  try {
    output = await PRESETS[preset](sharp(buffer, { limitInputPixels: 50_000_000 }).rotate())
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    throw ApiError.badRequest('This file could not be read as an image.', [{ field: 'photo', message: 'This file could not be read as an image.' }]);
  }
  const fileName = `${preset}-${crypto.randomUUID()}.jpg`;
  await fs.mkdir(env.uploadDir, { recursive: true });
  await fs.writeFile(filePath(fileName), output);
  return fileName;
}

/** Absolute path of a stored file. basename() keeps a bad value from leaving the folder. */
export function filePath(fileName) {
  return path.join(env.uploadDir, path.basename(fileName));
}

export async function deleteImage(fileName) {
  if (!fileName) return;
  await fs.unlink(filePath(fileName)).catch((err) => { if (err.code !== 'ENOENT') console.error(err); });
}
