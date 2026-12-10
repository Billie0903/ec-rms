import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { NOTIFICATIONS_CHANGED, notificationsApi } from '../../api/family.js';
import './notifications.css';

const POLL_MS = 60_000;

/** Bell in the top bar with the number of unread notifications. Checks again every minute. */
export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const location = useLocation();

  const refresh = useCallback(() => {
    notificationsApi.unreadCount().then(setUnread).catch(() => { /* keep the last count; try again next minute */ });
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    window.addEventListener(NOTIFICATIONS_CHANGED, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  // Moving between pages is a cheap moment to check again.
  useEffect(refresh, [location.pathname, refresh]);

  const label = unread ? `Thông báo: ${unread} chưa đọc` : 'Thông báo';
  return (
    <Link to="/notifications" className="bell" aria-label={label} title={label}>
      <BellIcon />
      {/* Teammate piece: show "9+" when there are more than 9 unread, with formatBadgeCount(). See docs/TEAM_GUIDE.md. */}
      {unread > 0 && <span className="bell-count">{unread}</span>}
    </Link>
  );
}

function BellIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
