// Mirrors server/src/validators/room.validator.js. Returns { field: message }.
export const MAX_BEDS_PER_ROOM = 8;

export function validateRoom(f) {
  const e = {};
  const code = f.code.trim();
  if (!code) e.code = 'Vui lòng nhập mã phòng.';
  else if (code.length > 20) e.code = 'Mã phòng tối đa 20 ký tự.';
  else if (!/^[\p{L}\d]+$/u.test(code)) e.code = 'Chỉ dùng chữ và số, ví dụ A201.';
  if (!f.roomType) e.roomType = 'Vui lòng chọn loại phòng.';
  const beds = Number(f.bedCount);
  if (f.bedCount === '' || !Number.isInteger(beds) || beds < 0 || beds > MAX_BEDS_PER_ROOM) e.bedCount = 'Số giường từ 0 đến 8.';
  if (f.floor !== '' && f.floor != null && (!Number.isInteger(Number(f.floor)) || Number(f.floor) < 0 || Number(f.floor) > 20)) e.floor = 'Tầng từ 0 đến 20.';
  if (f.zone && f.zone.length > 10) e.zone = 'Khu tối đa 10 ký tự.';
  if (f.name && f.name.length > 100) e.name = 'Tên phòng tối đa 100 ký tự.';
  if (f.note && f.note.length > 255) e.note = 'Ghi chú tối đa 255 ký tự.';
  return e;
}

export function validateSettings(f) {
  const e = {};
  const rooms = Number(f.maxRooms);
  const cap = Number(f.licensedCapacity);
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > 200) e.maxRooms = 'Số phòng tối đa từ 1 đến 200.';
  if (!Number.isInteger(cap) || cap < 1 || cap > 1000) e.licensedCapacity = 'Công suất từ 1 đến 1000 người.';
  const target = Number(f.nurseTarget);
  if (!Number.isInteger(target) || target < 1 || target > 30) e.nurseTarget = 'Mục tiêu từ 1 đến 30 người.';
  if (f.photoRetentionDays !== undefined) {
    const days = Number(f.photoRetentionDays);
    if (!Number.isInteger(days) || days < 1 || days > 90) e.photoRetentionDays = 'Từ 1 đến 90 ngày.';
  }
  return e;
}
