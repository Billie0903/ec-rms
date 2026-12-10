// Mirrors server/src/validators/summary.validator.js. Returns { field: message }.
export function validateSummary(f) {
  const e = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.weekStart || '')) e.weekStart = 'Chọn ngày bắt đầu tuần.';
  const text = (f.content || '').trim();
  if (text.length < 10) e.content = 'Tóm tắt cần ít nhất 10 ký tự.';
  else if (text.length > 5000) e.content = 'Tóm tắt tối đa 5000 ký tự.';
  return e;
}

/** Monday of the week that contains `date` (local time), as YYYY-MM-DD. */
export function mondayOf(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
