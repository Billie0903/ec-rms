import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { announceNotificationsChanged, notificationsApi } from '../../api/family.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { NOTIFICATION_KIND, formatDate } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import './notifications.css';

/** A relative's notifications: news from the center about the people they are linked to. */
export default function NotificationsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { data, loading, error, reload } = useFetch(() => notificationsApi.list({ page, unread: unreadOnly }), [page, unreadOnly]);
  const [busy, setBusy] = useState(false);

  async function open(n) {
    try {
      if (!n.readAt) { await notificationsApi.markRead(n.id); announceNotificationsChanged(); }
    } catch { /* still open the page */ }
    navigate(`/family/${n.residentId}`);
  }

  async function readAll() {
    setBusy(true);
    try { await notificationsApi.markAllRead(); announceNotificationsChanged(); reload(); } catch (err) { toast(errorMessage(err), 'error'); } finally { setBusy(false); }
  }

  const unread = data?.meta.unread ?? 0;
  return (
    <section className="notifications-page">
      <div className="page-header">
        <div>
          <h1>Thông báo</h1>
          <p className="muted">{unread ? `${unread} thông báo chưa đọc` : 'Bạn đã đọc hết thông báo.'}</p>
        </div>
        <div className="header-actions">
          <div className="segmented" role="group" aria-label="Lọc thông báo">
            <button className={unreadOnly ? '' : 'active'} aria-pressed={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(1); }}>Tất cả</button>
            <button className={unreadOnly ? 'active' : ''} aria-pressed={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(1); }}>Chưa đọc</button>
          </div>
          {unread > 0 && <button className="btn btn-secondary" disabled={busy} onClick={readAll}>Đánh dấu tất cả đã đọc</button>}
        </div>
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.data.length === 0 ? (
        <EmptyState title={unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
          message="Trung tâm sẽ báo cho bạn khi có tóm tắt tuần, ảnh mới hoặc tin quan trọng. Việc khẩn cấp, trung tâm luôn gọi điện trước." />
      ) : (
        <>
          <ul className="notification-list">
            {data.data.map((n) => (
              <li key={n.id}>
                <button className={`notification ${n.readAt ? '' : 'unread'} kind-${n.kind}`} onClick={() => open(n)}>
                  <span className="notification-dot" aria-hidden="true" />
                  <span className="notification-main">
                    <span className="notification-meta">
                      <span className={`pill ${n.kind === 'urgent' ? 'pill-red' : 'pill-gray'}`}>{NOTIFICATION_KIND[n.kind]}</span>
                      {/* Teammate piece: show "5 phút trước" with timeAgo(n.createdAt). See docs/TEAM_GUIDE.md. */}
                      <span className="muted small">{formatDate(n.createdAt, true)}</span>
                      {!n.readAt && <span className="sr-only">Chưa đọc</span>}
                    </span>
                    <strong className="notification-title">{n.title}</strong>
                    {n.body && <span className="notification-body">{n.body}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={setPage} />
        </>
      )}
    </section>
  );
}
