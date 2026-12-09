import { useSearchParams } from 'react-router-dom';
import { dosesApi } from '../../api/doses.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { formatDate } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { NURSE_ROLES, can } from '../../utils/permissions.js';
import DoseList from './DoseList.jsx';

/**
 * "Thuốc hôm nay": every dose due today (or yesterday, to catch up), grouped by time.
 * Nurses open on their own residents and can switch to everyone.
 */
export default function DosesPage() {
  const { user } = useAuth();
  const isNurse = NURSE_ROLES.includes(user.role);
  const [params, setParams] = useSearchParams();
  const scope = params.get('scope') ?? (isNurse ? 'me' : 'all');
  const when = params.get('day') === 'yesterday' ? 'yesterday' : 'today';
  const onlyOpen = params.get('open') === '1';

  const { data, loading, error, reload } = useFetch(
    () => dosesApi.checklist({ date: when === 'yesterday' ? 'yesterday' : '', nurseId: scope === 'me' ? 'me' : '' }),
    [scope, when],
  );

  const set = (key, value, fallback) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value === fallback) next.delete(key); else next.set(key, value);
    return next;
  }, { replace: true });

  const doses = data ? (onlyOpen ? data.doses.filter((d) => !d.record) : data.doses) : [];
  const s = data?.summary;

  return (
    <section>
      <div className="page-header">
        <h1>Thuốc {when === 'today' ? 'hôm nay' : 'hôm qua'}</h1>
        <div className="day-switch">
          <button className={`btn ${when === 'today' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => set('day', 'today', 'today')}>Hôm nay</button>
          <button className={`btn ${when === 'yesterday' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => set('day', 'yesterday', 'today')}>Hôm qua</button>
        </div>
      </div>
      {data && <p className="muted">{formatDate(data.date)} · Ghi lại từng liều sau khi cho uống. Từ chối hoặc bỏ lỡ cần ghi lý do.</p>}

      {isNurse && (
        <div className="tabs" role="tablist" aria-label="Phạm vi danh sách">
          {[['me', 'Của tôi'], ['all', 'Tất cả']].map(([value, label]) => (
            <button key={value} role="tab" aria-selected={scope === value} className={scope === value ? 'tab active' : 'tab'}
              onClick={() => set('scope', value, isNurse ? 'me' : 'all')}>{label}</button>
          ))}
        </div>
      )}

      {s && (
        <div className="dose-summary">
          <span className="stat"><strong>{s.open}</strong>chưa ghi</span>
          <span className="stat"><strong>{s.given}</strong>đã cho uống</span>
          <span className="stat"><strong>{s.refused}</strong>từ chối</span>
          <span className="stat"><strong>{s.missed}</strong>bỏ lỡ</span>
          <label className="checkbox small"><input type="checkbox" checked={onlyOpen} onChange={(e) => set('open', e.target.checked ? '1' : '0', '0')} /> Chỉ hiện liều chưa ghi</label>
        </div>
      )}

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : doses.length === 0 ? (
        <div className="card">
          <EmptyState
            title={onlyOpen && data.doses.length ? 'Đã ghi đủ tất cả các liều' : 'Không có liều thuốc nào'}
            message={scope === 'me' && !data.doses.length ? 'Bạn chưa phụ trách người cao tuổi nào có thuốc trong ngày. Chọn "Tất cả" để xem cả trung tâm.' : undefined}
          />
        </div>
      ) : (
        <DoseList day={{ ...data, doses }} canRecord={can(user, 'doses.record')} onChange={reload} />
      )}
    </section>
  );
}
