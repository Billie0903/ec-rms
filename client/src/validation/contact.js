// Mirrors server/src/utils/contact.js
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VN_PHONE = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

/** "0912 345 678" or "+84912345678" → "0912345678"; null if not a Vietnamese mobile number. */
export function normalizePhone(value) {
  const compact = String(value ?? '').replace(/[\s.()-]/g, '');
  if (!VN_PHONE.test(compact)) return null;
  return compact.startsWith('+84') ? `0${compact.slice(3)}` : compact;
}

/** An email or a phone number, as typed on the sign-in page. */
export function isValidIdentifier(value) {
  const text = String(value ?? '').trim();
  return text.includes('@') ? EMAIL_RE.test(text) : Boolean(normalizePhone(text));
}
