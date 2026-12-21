/**
 * Default permissions, used only to show or hide buttons and tabs. The server checks every request itself.
 * The PHP server sends each user's real permissions (after changes on the "Phân quyền" board) with
 * /auth/me as user.permissions; can() uses those when present and this table otherwise.
 *
 * Roles:
 *   admin       full control; the first Admin is the locked Owner (users.is_owner)
 *   office      admissions, profiles, relatives; no medical records
 *   head_nurse  runs daily care, assigns nurses, edits medicines and allergies
 *   pharmacist  edits medicines and allergies, records care like a nurse
 *   nurse       records vitals, notes, schedule, photos and doses
 *   relative    family portal only
 */
export const ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse', 'relative'];
export const STAFF_ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse'];
export const CLINICAL_ROLES = ['admin', 'head_nurse', 'pharmacist', 'nurse'];
/** Who can be a resident's primary nurse; they see "Của tôi" first on the resident list. */
export const NURSE_ROLES = ['head_nurse', 'nurse'];
const MEDICINE_EDITORS = ['admin', 'head_nurse', 'pharmacist'];

export const PERMISSIONS = {
  'residents.read': STAFF_ROLES,
  'residents.write': ['admin', 'office', 'head_nurse'],
  'residents.archive': ['admin'],
  'archive.request': ['office', 'head_nurse', 'pharmacist', 'nurse'],
  'allergies.read': STAFF_ROLES,
  'allergies.write': MEDICINE_EDITORS,
  'conditions.read': CLINICAL_ROLES,
  'conditions.write': MEDICINE_EDITORS,
  'medications.read': CLINICAL_ROLES,
  'medications.write': MEDICINE_EDITORS,
  'doses.read': CLINICAL_ROLES,
  'doses.record': CLINICAL_ROLES,
  'care.read': CLINICAL_ROLES,
  'care.write': CLINICAL_ROLES,
  'care.delete': ['admin'],
  'photos.read': CLINICAL_ROLES,
  'photos.write': CLINICAL_ROLES,
  'summaries.read': CLINICAL_ROLES,
  'summaries.write': CLINICAL_ROLES,
  'rooms.read': STAFF_ROLES,
  'rooms.manage': ['admin'],
  'placement.write': ['admin', 'office', 'head_nurse'],
  'assignments.manage': ['admin', 'head_nurse'],
  'relatives.read': STAFF_ROLES,
  'relatives.write': ['admin', 'office'],
  'calls.read': STAFF_ROLES,
  'calls.log': STAFF_ROLES,
  'family.notify': ['admin', 'office', 'head_nurse'],
  'users.manage': ['admin'],
  'users.manage_staff': ['admin', 'office'],
  'audit.read': ['admin'],
  'permissions.manage': ['admin'],
  // Care log: everyone's (admin, head nurse, pharmacist) or only your own.
  'carelog.read_all': ['admin', 'head_nurse', 'pharmacist'],
  'carelog.read_own': CLINICAL_ROLES,
  // Spreadsheets: export holds health data, import creates residents and medicines.
  'data.export': ['admin', 'head_nurse'],
  'data.import': ['admin', 'head_nurse'],
  'stock.read': STAFF_ROLES,
  'stock.receive': STAFF_ROLES,
  'stock.issue': CLINICAL_ROLES,
  'stock.manage': ['admin', 'head_nurse', 'pharmacist'],
  'family.read': ['relative'],
};

/** Names on the "Phân quyền" board (from server-php Permissions::CATALOG), for the activity log. */
export const PERMISSION_LABELS = {
  'residents.read': 'Xem danh sách và hồ sơ',
  'residents.write': 'Thêm và sửa hồ sơ',
  'archive.request': 'Gửi yêu cầu lưu trữ hồ sơ',
  'residents.archive': 'Duyệt lưu trữ / khôi phục hồ sơ',
  'allergies.read': 'Xem dị ứng',
  'allergies.write': 'Sửa dị ứng',
  'conditions.read': 'Xem bệnh lý',
  'conditions.write': 'Sửa bệnh lý',
  'medications.read': 'Xem thuốc',
  'medications.write': 'Kê và sửa thuốc',
  'doses.read': 'Xem thuốc hôm nay',
  'doses.record': 'Ghi đã cho uống thuốc',
  'care.read': 'Xem chỉ số, ghi chú, lịch',
  'care.write': 'Ghi chỉ số, ghi chú, lịch',
  'care.delete': 'Xóa ghi chép của người khác',
  'photos.read': 'Xem ảnh gửi gia đình',
  'photos.write': 'Đăng ảnh gửi gia đình',
  'summaries.read': 'Xem tóm tắt tuần',
  'summaries.write': 'Viết tóm tắt tuần',
  'rooms.read': 'Xem phòng và giường',
  'rooms.manage': 'Thêm và sửa phòng, giường, cài đặt',
  'placement.write': 'Xếp và chuyển giường',
  'assignments.manage': 'Phân công điều dưỡng',
  'relatives.read': 'Xem người thân được liên kết',
  'relatives.write': 'Liên kết người thân, tạo tài khoản gia đình, gửi link đặt lại mật khẩu cho người thân',
  'calls.read': 'Xem nhật ký gọi gia đình',
  'calls.log': 'Ghi cuộc gọi gia đình',
  'family.notify': 'Gửi thông báo cho gia đình',
  'users.manage_staff': 'Tạo, sửa, khóa tài khoản và gửi link đặt lại mật khẩu (trừ Quản trị viên)',
  'users.manage': 'Quản lý mọi tài khoản, kể cả Quản trị viên',
  'permissions.manage': 'Mở bảng phân quyền này',
  'carelog.read_own': 'Xem nhật ký công việc của mình',
  'carelog.read_all': 'Xem nhật ký công việc của mọi người',
  'audit.read': 'Xem nhật ký hoạt động (lịch sử thay đổi)',
  'stock.read': 'Xem tồn kho, hạn dùng, danh sách cần bổ sung',
  'stock.receive': 'Ghi nhận thuốc / vật tư nhận vào (có giá, ghi chú)',
  'stock.issue': 'Xuất vật tư, ghi mở chai / tuýp',
  'stock.manage': 'Danh mục, kiểm kê, hủy, trả gia đình, ghép thuốc, đóng yêu cầu',
  'data.export': 'Xuất Excel (có dữ liệu sức khỏe)',
  'data.import': 'Nhập Excel (tạo hồ sơ, dị ứng, thuốc)',
  'family.read': 'Trang “Người thân của tôi”',
};

/**
 * can(user, 'medications.write'): true when the signed-in user holds the permission.
 * An array means any one of them: can(user, ['users.manage', 'users.manage_staff']).
 */
export function can(user, permission) {
  if (!user) return false;
  if (Array.isArray(permission)) return permission.some((p) => can(user, p));
  if (Array.isArray(user.permissions)) return user.permissions.includes(permission);
  return Boolean(PERMISSIONS[permission]?.includes(user.role));
}
