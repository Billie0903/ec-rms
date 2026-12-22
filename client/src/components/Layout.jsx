import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { adminApi } from '../api/admin.js';
import { stockApi } from '../api/stock.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { OWNER_LABEL, ROLE_LABELS } from '../utils/messages.js';
import { can } from '../utils/permissions.js';
import { ChangePasswordModal } from './ChangePasswordModal.jsx';
import { AccountPhotoModal } from './AccountPhotoModal.jsx';
import { Avatar } from './Avatar.jsx';
import { NotificationBell } from '../features/notifications/NotificationBell.jsx';

/** Menu items, each shown only to roles that hold its permission. */
const NAV = [
  { to: '/residents', label: 'Người cao tuổi', permission: 'residents.read' },
  { to: '/doses', label: 'Thuốc hôm nay', permission: 'doses.read' },
  { to: '/rooms', label: 'Phòng & giường', permission: 'rooms.read' },
  { to: '/stock', label: 'Kho thuốc & vật tư', permission: 'stock.read', badge: 'stock' },
  { to: '/assignments', label: 'Phân công điều dưỡng', permission: 'assignments.manage' },
  { to: '/care-log', label: 'Nhật ký công việc', permission: 'carelog.read_own' },
  { to: '/data', label: 'Nhập / xuất Excel', permission: 'data.export' },
  { to: '/admin/approvals', label: 'Yêu cầu lưu trữ', permission: 'residents.archive' },
  { to: '/admin/users', label: 'Tài khoản', permission: ['users.manage', 'users.manage_staff'], badge: 'deletes' },
  { to: '/admin/permissions', label: 'Phân quyền', permission: 'permissions.manage' },
  { to: '/admin/audit', label: 'Nhật ký', permission: 'audit.read' },
  { to: '/family', label: 'Người thân của tôi', permission: 'family.read' },
  { to: '/notifications', label: 'Thông báo', permission: 'family.read' },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const stockBadge = useStockBadge(can(user, 'stock.read'));
  const deleteBadge = useDeleteRequestBadge(Boolean(user.is_owner));

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="menu-toggle" aria-label="Mở menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>☰</button>
        <span className="brand">EC-RMS</span>
        <div className="topbar-user">
          {can(user, 'family.read') && <NotificationBell />}
          <button type="button" className="topbar-me" title="Ảnh đại diện" onClick={() => setPhotoModalOpen(true)}>
            <Avatar name={user.full_name} src={user.photo_url} size="xs" />
            <span className="user-name">{user.full_name}</span>
          </button>
          <span className="badge">{user.is_owner ? `${ROLE_LABELS.admin} · ${OWNER_LABEL}` : ROLE_LABELS[user.role]}</span>
          <button type="button" className="btn btn-link" onClick={() => setPasswordModalOpen(true)}>Đổi mật khẩu</button>
          <button className="btn btn-link" onClick={handleLogout}>Đăng xuất</button>
        </div>
      </header>

      <nav className={menuOpen ? 'sidebar open' : 'sidebar'} onClick={() => setMenuOpen(false)}>
        {NAV.filter((item) => can(user, item.permission)).map((item) => (
          <NavLink key={item.to} to={item.to} className="nav-link">
            {item.label}
            {item.badge === 'stock' && stockBadge > 0 && <span className="nav-badge" title="Cần bổ sung, cần gọi gia đình hoặc sắp hết hạn">{stockBadge > 9 ? '9+' : stockBadge}</span>}
            {item.badge === 'deletes' && deleteBadge > 0 && <span className="nav-badge" title="Yêu cầu xóa tài khoản đang chờ bạn">{deleteBadge > 9 ? '9+' : deleteBadge}</span>}
          </NavLink>
        ))}
      </nav>

      <main className="content">
        <Outlet />
      </main>

      <ChangePasswordModal open={passwordModalOpen} onClose={() => setPasswordModalOpen(false)} />
      <AccountPhotoModal open={photoModalOpen} target={user} onClose={() => setPhotoModalOpen(false)} />
    </div>
  );
}

/** Items needing attention in stock (low, family to phone, expiring), refreshed on each page change and every 5 minutes. */
function useStockBadge(enabled) {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    stockApi.counts().then((c) => { if (live) setCount(c.low + c.expiring); }).catch(() => {});
    return () => { live = false; };
  }, [enabled, pathname, tick]);
  return count;
}

/** Requests to delete an account, waiting for the Owner. */
function useDeleteRequestBadge(enabled) {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const load = () => adminApi.listDeleteRequests().then((rows) => { if (live) setCount(rows.length); }).catch(() => {});
    load();
    window.addEventListener('delete-requests-changed', load);
    return () => { live = false; window.removeEventListener('delete-requests-changed', load); };
  }, [enabled, pathname]);
  return count;
}
