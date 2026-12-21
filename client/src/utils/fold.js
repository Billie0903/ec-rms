/** Lower-case text without Vietnamese accents, for searches typed without them ("nguyen" finds "Nguyễn"). */
export function fold(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}
