/** Vietnamese mobile numbers: 0 or +84, then 3/5/7/8/9 and 8 more digits. */
const VN_PHONE = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

/** "0912 000 004", "0912.000.004" and "+84912000004" all become "0912000004". null if not a valid number. */
export function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const compact = value.replace(/[\s.()-]/g, '');
  if (!VN_PHONE.test(compact)) return null;
  return compact.startsWith('+84') ? `0${compact.slice(3)}` : compact;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * What someone typed to sign in: { email } or { phone }, or null if it is neither.
 */
export function parseIdentifier(value) {
  const text = String(value ?? '').trim();
  if (text.includes('@')) return EMAIL.test(text) ? { email: text.toLowerCase() } : null;
  const phone = normalizePhone(text);
  return phone ? { phone } : null;
}
