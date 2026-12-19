// Photo updates are deleted a few days after they are posted (Admin setting, 7 days by default).

const DAY_MS = 24 * 60 * 60 * 1000;
const parse = (v) => new Date(String(v).replace(' ', 'T'));

/** Days left before the photo is deleted, rounded up (0 = goes today). */
export function daysLeft(expiresAt, now = Date.now()) {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((parse(expiresAt).getTime() - now) / DAY_MS));
}

/** "Còn 3 ngày", "Còn 1 ngày", "Sắp bị xóa" (under a day). */
export function expiryLabel(expiresAt, now = Date.now()) {
  const left = daysLeft(expiresAt, now);
  if (left === null) return '';
  if (parse(expiresAt).getTime() - now < DAY_MS) return 'Sắp bị xóa';
  return `Còn ${left} ngày`;
}

/** Link that makes the browser save the photo instead of opening it. */
export const downloadUrl = (url) => `${url}${url.includes('?') ? '&' : '?'}download=1`;
