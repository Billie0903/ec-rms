// Vietnamese labels and number formats for the stock pages.
export const SOURCE = {
  family: 'Gia đình mang vào',
  center: 'Trung tâm mua',
  prescription: 'Trung tâm mua theo đơn bác sĩ',
  other: 'Khác (tặng, mẫu…)',
};
export const KIND = { medicine: 'Thuốc', supply: 'Vật tư' };
export const MOVE = {
  receive: 'Nhận vào',
  dose: 'Cho uống',
  dose_undo: 'Sửa liều (hoàn lại)',
  issue: 'Xuất dùng',
  count: 'Kiểm kê',
  discard: 'Hủy bỏ',
  return: 'Trả gia đình',
  open: 'Mở hộp/lọ',
};
export const DISCARD_REASON = { expired: 'Hết hạn', damaged: 'Hỏng / vỡ', lost: 'Thất lạc', other: 'Khác' };
export const REQUEST_STATUS = { open: 'Chưa xử lý', notified: 'Đã báo gia đình', called: 'Đã gọi gia đình', closed: 'Đã xong', cancelled: 'Đã hủy' };

const num = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
export const fmtQty = (n, unit) => (n == null ? '—' : `${num.format(Number(n))}${unit ? ` ${unit}` : ''}`);
export const fmtMoney = (n) => (n == null ? '—' : `${money.format(Number(n))} đ`);
const days = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export const fmtDays = (d) => (d == null ? '—' : d < 1 ? 'dưới 1 ngày' : `${days.format(Math.floor(d * 10) / 10)} ngày`);

/** 'YYYY-MM-DD' in the browser's own day (the center's computers are in Vietnam). */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
