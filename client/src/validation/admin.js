// Mirrors server/src/validators/user.validator.js
import { EMAIL_RE, normalizePhone } from './contact.js';

/** Everyone signs in with an email or a phone; relatives always with a phone. */
export function validatePerson(f, { requireRole = false } = {}) {
  const e = {};
  const email = (f.email ?? '').trim();
  const phone = (f.phone ?? '').trim();
  if ((f.fullName ?? '').trim().length < 2) e.fullName = 'Họ tên cần ít nhất 2 ký tự.';
  if (email && !EMAIL_RE.test(email)) e.email = 'Vui lòng nhập email hợp lệ.';
  if (phone && !normalizePhone(phone)) e.phone = 'Số điện thoại không hợp lệ (VD: 0901234567).';
  if (f.role === 'relative' && !phone && !e.phone) e.phone = 'Người thân cần số điện thoại để đăng nhập.';
  else if (!email && !phone) e.email = 'Nhập email hoặc số điện thoại.';
  if (requireRole && !f.role) e.role = 'Vui lòng chọn vai trò.';
  return e;
}

export function validateLink(f) {
  const e = {};
  if (f.mode === 'existing' && !f.relativeUserId) e.relativeUserId = 'Vui lòng chọn tài khoản người thân.';
  if (f.mode === 'new') Object.assign(e, validatePerson({ ...f, role: 'relative' }));
  if (f.relationship.trim().length < 2) e.relationship = 'Vui lòng nhập quan hệ (VD: Con gái).';
  if (!f.consentConfirmed) e.consentConfirmed = 'Cần xác nhận đã ghi nhận sự đồng ý.';
  return e;
}
