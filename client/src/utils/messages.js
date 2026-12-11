/** Vietnamese messages for API error codes. Falls back to the server's message. */
const BY_CODE = {
  NETWORK_ERROR: 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.',
  UNAUTHORIZED: 'Vui lòng đăng nhập.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Không tìm thấy dữ liệu.',
  AI_DISABLED: 'Tính năng AI đang tắt trên máy chủ.',
  AI_UNAVAILABLE: 'Chưa kết nối được dịch vụ AI. Vui lòng thử lại sau ít phút.',
  AI_BUSY: 'Dịch vụ AI đã hết lượt miễn phí trong lúc này. Vui lòng thử lại sau.',
  TOO_MANY_REQUESTS: 'Bạn đã thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.',
  VALIDATION_ERROR: 'Một số thông tin chưa hợp lệ.',
  INTERNAL_ERROR: 'Đã có lỗi xảy ra. Vui lòng thử lại.',
  BED_TAKEN: 'Giường này vừa có người được xếp. Vui lòng chọn giường khác.',
  BED_UNAVAILABLE: 'Giường này đang ngừng sử dụng.',
  ALREADY_IN_BED: 'Người cao tuổi đang ở giường này rồi.',
  EMAIL_TAKEN: 'Email này đã được dùng cho tài khoản khác.',
  PHONE_TAKEN: 'Số điện thoại này đã được dùng cho tài khoản khác.',
  RESIDENT_NOT_LIVING_HERE: 'Chỉ xếp giường cho người đang ở trung tâm hoặc đang nằm viện.',
};

/** Messages that need the error's details (names, limits). */
const WITH_DETAILS = {
  ROOM_LIMIT: (d) => `Trung tâm giới hạn ${d.maxRooms} phòng. Hãy tăng giới hạn trong phần Cài đặt trước.`,
  CAPACITY_FULL: (d) => `Trung tâm đã đủ ${d.licensedCapacity} người theo giấy phép.`,
  OVER_TARGET: (d) => `${d.nurse} sẽ phụ trách ${d.count} người, vượt mục tiêu ${d.target}.`,
  BED_OCCUPIED: (d) => `Cần chuyển người đang ở trước: ${d.residents.map((r) => `${r.fullName} (${r.bedCode})`).join(', ')}.`,
};

export function errorMessage(err, overrides = {}) {
  if (!overrides[err?.code] && WITH_DETAILS[err?.code] && err.details) return WITH_DETAILS[err.code](err.details);
  return overrides[err?.code] || BY_CODE[err?.code] || err?.message || BY_CODE.INTERNAL_ERROR;
}

export const ROLE_LABELS = {
  admin: 'Quản trị viên',
  office: 'Văn phòng',
  head_nurse: 'Điều dưỡng trưởng',
  pharmacist: 'Dược sĩ',
  nurse: 'Điều dưỡng',
  relative: 'Người thân',
};
export const OWNER_LABEL = 'Chủ sở hữu';
