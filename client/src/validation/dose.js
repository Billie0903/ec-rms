// Mirrors server/src/validators/dose.validator.js. Returns an error message or ''.
export function validateDoseNote(status, note) {
  if (status === 'given') return '';
  const text = (note || '').trim();
  if (text.length < 3) return 'Ghi lý do (ít nhất 3 ký tự).';
  if (text.length > 255) return 'Lý do tối đa 255 ký tự.';
  return '';
}
