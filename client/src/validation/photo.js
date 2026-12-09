// Keep in sync with server/src/middlewares/upload.js and validators/photo.validator.js
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PHOTO_MB = 10;
export const CAPTION_MAX = 500;

/** Returns an error message, or '' when the file is fine. */
export function checkPhotoFile(file) {
  if (!file) return 'Vui lòng chọn ảnh.';
  if (!PHOTO_TYPES.includes(file.type)) return 'Chỉ nhận ảnh JPG, PNG hoặc WebP.';
  if (file.size > MAX_PHOTO_MB * 1024 * 1024) return `Ảnh quá lớn. Tối đa ${MAX_PHOTO_MB} MB.`;
  return '';
}

export function validateCaption(caption) {
  return (caption ?? '').trim().length > CAPTION_MAX ? `Chú thích tối đa ${CAPTION_MAX} ký tự.` : '';
}
