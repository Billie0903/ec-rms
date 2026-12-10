// Mirrors server/src/validators/family.validator.js. Each returns { field: message }.

export function validateNotification(f) {
  const e = {};
  const title = (f.title || '').trim();
  if (title.length < 5) e.title = 'Tiêu đề cần ít nhất 5 ký tự.';
  else if (title.length > 150) e.title = 'Tiêu đề tối đa 150 ký tự.';
  if ((f.body || '').trim().length > 1000) e.body = 'Nội dung tối đa 1000 ký tự.';
  return e;
}

/** Any number staff dialled: mobile, landline or overseas. */
export const isDialledPhone = (v) => /^\+?\d{6,15}$/.test(String(v || '').replace(/[\s.()-]/g, ''));

export function validateCall(f) {
  const e = {};
  if (!f.relativeUserId) {
    if (!(f.contactName || '').trim()) e.contactName = 'Nhập tên người được gọi.';
    if (!f.phone) e.phone = 'Nhập số điện thoại đã gọi.';
  }
  if (f.phone && !isDialledPhone(f.phone)) e.phone = 'Số điện thoại không hợp lệ.';
  if (!f.reason) e.reason = 'Chọn lý do gọi.';
  if (!f.outcome) e.outcome = 'Chọn kết quả cuộc gọi.';
  if ((f.note || '').length > 500) e.note = 'Ghi chú tối đa 500 ký tự.';
  return e;
}
