import { useState } from 'react';
import { adminApi } from '../../api/admin.js';
import { useFetch } from '../../hooks/useFetch.js';
import { Pagination } from '../../components/Pagination.jsx';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { formatDate } from '../../utils/labels.js';
import { ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import { PERMISSION_LABELS } from '../../utils/permissions.js';

const ACTIONS = {
  'auth.': 'Đăng nhập / kích hoạt', 'resident.': 'Hồ sơ người cao tuổi', 'relative.': 'Liên kết người thân', 'user.': 'Tài khoản',
  'medication.': 'Thuốc', 'vitals.': 'Chỉ số sức khỏe', 'care_note.': 'Ghi chú chăm sóc', 'schedule.': 'Lịch',
  'allergy.': 'Dị ứng', 'condition.': 'Bệnh lý', 'photo_update.': 'Ảnh gửi gia đình', 'permissions.': 'Phân quyền', 'stock.': 'Kho thuốc & vật tư',
};

const ACTION_LABELS = {
  'auth.login': 'Đăng nhập', 'auth.activate': 'Kích hoạt tài khoản',
  'resident.create': 'Thêm hồ sơ', 'resident.update': 'Sửa hồ sơ', 'resident.archive': 'Lưu trữ hồ sơ', 'resident.restore': 'Khôi phục hồ sơ',
  'resident.archive_request': 'Yêu cầu lưu trữ', 'resident.archive_reject': 'Từ chối lưu trữ',
  'user.create': 'Tạo tài khoản', 'user.update': 'Sửa tài khoản', 'user.promote_admin': 'Cấp quyền Quản trị', 'user.role_change': 'Đổi vai trò',
  'user.delete': 'Xóa tài khoản', 'user.delete_request': 'Yêu cầu xóa tài khoản', 'user.delete_refuse': 'Từ chối xóa tài khoản', 'user.delete_withdraw': 'Rút yêu cầu xóa tài khoản', 'user.disable': 'Khóa tài khoản', 'user.enable': 'Mở khóa tài khoản', 'user.resend_invite': 'Gửi lại link kích hoạt',
  'relative.link': 'Liên kết người thân', 'relative.unlink': 'Hủy liên kết', 'relative.relink': 'Liên kết lại', 'relative.update': 'Đổi quyền xem',
  'resident.photo_add': 'Thêm ảnh đại diện', 'resident.photo_replace': 'Đổi ảnh đại diện', 'resident.photo_remove': 'Xóa ảnh đại diện',
  'photo_update.create': 'Đăng ảnh', 'photo_update.update': 'Sửa chú thích ảnh', 'photo_update.delete': 'Xóa ảnh', 'photo_update.expire': 'Tự xóa ảnh cũ',
  'permissions.change': 'Đổi phân quyền', 'permissions.reset': 'Khôi phục phân quyền mặc định', 'user.reset_link': 'Tạo link đặt lại mật khẩu',
  'stock.category_create': 'Thêm nhóm kho', 'stock.category_update': 'Sửa nhóm kho', 'stock.item_create': 'Thêm mặt hàng', 'stock.item_update': 'Sửa mặt hàng',
  'stock.receive': 'Nhận hàng vào kho', 'stock.issue': 'Xuất kho', 'stock.count': 'Kiểm kê', 'stock.discard': 'Hủy hàng', 'stock.return': 'Trả gia đình',
  'stock.open': 'Ghi ngày mở', 'stock.restock_closed': 'Đóng yêu cầu bổ sung', 'stock.restock_cancelled': 'Hủy yêu cầu bổ sung',
  'medication.stock_link': 'Ghép thuốc với kho',
};
const label = (a) => ACTION_LABELS[a] || a;
const ENTITY = { user: 'Tài khoản', resident: 'Hồ sơ', deletion_request: 'Yêu cầu lưu trữ', resident_relative: 'Liên kết', photo_update: 'Ảnh', role: 'Vai trò', stock_batch: 'Lô hàng', stock_item: 'Mặt hàng', stock_category: 'Nhóm kho', restock_request: 'Yêu cầu bổ sung', medication: 'Thuốc' };

export default function AuditPage() {
  const [filters, setFilters] = useState({ action: '', from: '', to: '', page: 1 });
  const { data, loading, error, reload } = useFetch(() => adminApi.listAudit({ ...filters, pageSize: 20 }), [filters.action, filters.from, filters.to, filters.page]);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value, page: 1 }));

  return (
    <section>
      <h1>Nhật ký hoạt động</h1>
      <div className="toolbar card">
        <select className="input" aria-label="Loại hoạt động" value={filters.action} onChange={set('action')}>
          <option value="">Mọi hoạt động</option>
          {Object.entries(ACTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <label className="inline-label">Từ <input type="date" className="input" value={filters.from} onChange={set('from')} /></label>
        <label className="inline-label">Đến <input type="date" className="input" value={filters.to} onChange={set('to')} /></label>
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.data.length === 0 ? (
        <EmptyState title="Không có hoạt động nào" />
      ) : (
        <>
          <table className="table responsive-table">
            <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hoạt động</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
            <tbody>
              {data.data.map((a) => (
                <tr key={a.id}>
                  <td data-label="Thời gian">{formatDate(a.createdAt, true)}</td>
                  <td data-label="Người thực hiện">{a.actorName || (a.actorRole ? '—' : 'Hệ thống')}{a.actorRole && <div className="muted small">{ROLE_LABELS[a.actorRole]}</div>}</td>
                  <td data-label="Hoạt động">{label(a.action)}</td>
                  <td data-label="Đối tượng">{ENTITY[a.entityType] || a.entityType}{a.entityId != null && ` #${a.entityId}`}</td>
                  <td data-label="Chi tiết" className="small">{describe(a)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={(p) => setFilters((f) => ({ ...f, page: p }))} />
        </>
      )}
    </section>
  );
}

function describe(a) {
  const before = a.beforeData ? (typeof a.beforeData === 'string' ? JSON.parse(a.beforeData) : a.beforeData) : null;
  const after = a.afterData ? (typeof a.afterData === 'string' ? JSON.parse(a.afterData) : a.afterData) : null;
  if (a.action === 'user.delete' && before) return [before.fullName, before.email, before.phone, ROLE_LABELS[before.role]].filter(Boolean).join(' · ');
  if (!after) return '—';
  if (a.action === 'user.delete_request') return `Lý do: ${after.reason}`;
  if (a.action.startsWith('permissions.')) {
    const { role, ...flags } = after;
    const list = (on) => Object.keys(flags).filter((k) => flags[k] === on).map((k) => PERMISSION_LABELS[k] || k).join(', ');
    return [`${ROLE_LABELS[role] || role}`, list(true) && `bật: ${list(true)}`, list(false) && `tắt: ${list(false)}`].filter(Boolean).join(' · ');
  }
  return Object.keys(after).map((k) => (before && k in before ? `${k}: ${before[k]} → ${after[k]}` : `${k}: ${after[k]}`)).join('; ');
}
