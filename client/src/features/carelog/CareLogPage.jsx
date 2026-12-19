import { Link, useSearchParams } from 'react-router-dom';
import { careLogApi } from '../../api/careLog.js';
import { useFetch } from '../../hooks/useFetch.js';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { CALL_OUTCOME, CALL_REASON, DOSE_STATUS, NOTE_CATEGORY, formatDate, timeOf } from '../../utils/labels.js';
import { ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import { describeChange } from './describeChange.js';
import './carelog.css';

const TYPES = [
  ['all', 'Tất cả'], ['doses', 'Thuốc'], ['vitals', 'Chỉ số'], ['notes', 'Ghi chú'],
  ['calls', 'Gọi gia đình'], ['photos', 'Ảnh'], ['changes', 'Sửa / xóa'],
];
const TYPE_LABEL = Object.fromEntries(TYPES);

const shift = (day, n) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * "Nhật ký công việc": who gave which dose, measured which vital signs, wrote, called,
 * posted or changed what, and what is still missing today.
 * Admin, head nurse and pharmacist see everyone; nurses see their own log.
 */
export default function CareLogPage() {
  const [params, setParams] = useSearchParams();
  const userId = params.get('user') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const type = params.get('type') ?? 'all';

  const { data, loading, error, reload } = useFetch(() => careLogApi.get({ userId, from, to, type }), [userId, from, to, type]);

  const set = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(changes)) { if (!v || (k === 'type' && v === 'all')) next.delete(k); else next.set(k, v); }
    return next;
  }, { replace: true });

  const today = data?.today;
  const days = data ? groupByDay(data.items) : [];

  return (
    <section className="carelog">
      <div className="page-header">
        <h1>Nhật ký công việc{data?.user ? `: ${data.user.fullName}` : ''}</h1>
      </div>
      <p className="muted">
        {data && !data.canSeeAll ? 'Những việc bạn đã ghi lại trong ứng dụng.' : 'Ai đã cho uống thuốc, đo chỉ số, ghi chú, gọi gia đình hay sửa hồ sơ, và việc gì còn thiếu hôm nay.'}
      </p>

      <div className="card carelog-filters">
        {data?.canSeeAll && (
          <label className="field">
            <span>Nhân viên</span>
            <select className="input" value={userId} onChange={(e) => set({ user: e.target.value })}>
              <option value="">Tất cả nhân viên</option>
              {data.staff.map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} · {ROLE_LABELS[s.role]}{s.status !== 'active' ? ' (đã nghỉ)' : ''}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Từ ngày</span>
          <input className="input" type="date" value={from || data?.from || ''} max={today} onChange={(e) => set({ from: e.target.value })} />
        </label>
        <label className="field">
          <span>Đến ngày</span>
          <input className="input" type="date" value={to || data?.to || ''} max={today} onChange={(e) => set({ to: e.target.value })} />
        </label>
        {today && (
          <div className="carelog-quick">
            <button className="btn btn-secondary" onClick={() => set({ from: '', to: '' })}>Hôm nay</button>
            <button className="btn btn-secondary" onClick={() => set({ from: shift(today, -1), to: shift(today, -1) })}>Hôm qua</button>
            <button className="btn btn-secondary" onClick={() => set({ from: shift(today, -6), to: today })}>7 ngày</button>
            <button className="btn btn-secondary" onClick={() => set({ from: shift(today, -29), to: today })}>30 ngày</button>
          </div>
        )}
      </div>

      <div className="tabs" role="tablist" aria-label="Loại việc">
        {TYPES.map(([value, label]) => (
          <button key={value} role="tab" aria-selected={type === value} className={type === value ? 'tab active' : 'tab'} onClick={() => set({ type: value })}>{label}</button>
        ))}
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : (
        <>
          {data.gaps && (type === 'all' || type === 'doses' || type === 'vitals') && <Gaps gaps={data.gaps} today={today} type={type} />}
          {data.summary.length > 0 && (data.canSeeAll && !userId) && <Summary rows={data.summary} onPick={(id) => set({ user: String(id) })} />}

          <h2 className="h2">
            {data.from === data.to ? formatDate(data.from) : `${formatDate(data.from)} – ${formatDate(data.to)}`}
            <span className="muted small"> · {data.items.length}{data.truncated ? '+' : ''} mục</span>
          </h2>
          {data.truncated && <p className="muted small">Chỉ hiện 1.500 mục mới nhất. Chọn khoảng ngày ngắn hơn hoặc một nhân viên để xem đủ.</p>}
          {days.length === 0 ? (
            <div className="card"><EmptyState title="Không có gì được ghi lại" message="Thử chọn ngày khác hoặc loại việc khác." /></div>
          ) : days.map(([day, items]) => (
            <div key={day} className="card carelog-day">
              <h3>{formatDate(day)}</h3>
              <ol className="carelog-list">
                {items.map((item) => <Entry key={`${item.type}-${item.id}`} item={item} showActor={!data.user} />)}
              </ol>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function groupByDay(items) {
  const map = new Map();
  for (const item of items) {
    const day = String(item.at).slice(0, 10);
    if (!map.has(day)) map.set(day, []);
    map.get(day).push(item);
  }
  return [...map.entries()];
}

function Gaps({ gaps, today, type }) {
  const label = gaps.date === today ? 'hôm nay' : `ngày ${formatDate(gaps.date)}`;
  const showDoses = type !== 'vitals';
  const showVitals = type !== 'doses';
  if ((!showDoses || !gaps.doses.length) && (!showVitals || !gaps.noVitals.length)) {
    return <div className="card carelog-gaps ok">Không còn việc nào bị thiếu {label}{gaps.onlyResidentsOf ? ` (người cao tuổi do ${gaps.onlyResidentsOf} phụ trách)` : ''}.</div>;
  }
  return (
    <div className="card carelog-gaps">
      <h2 className="h2">Còn thiếu {label}{gaps.onlyResidentsOf ? <span className="muted small"> · người cao tuổi do {gaps.onlyResidentsOf} phụ trách</span> : null}</h2>
      {showDoses && gaps.doses.length > 0 && (
        <>
          <h3>Liều thuốc chưa ghi ({gaps.doses.length})</h3>
          <p className="muted small">{gaps.date === today ? 'Đã quá giờ uống nhưng chưa ai đánh dấu.' : 'Cả ngày không ai đánh dấu.'}</p>
          <ul className="carelog-gap-list">
            {gaps.doses.map((d) => (
              <li key={`${d.medicationId}-${d.time}`}>
                <strong>{d.time}</strong> <Link to={`/residents/${d.residentId}`}>{d.residentName}</Link>
                {d.bedCode && <span className="muted"> · {d.bedCode}</span>} · {d.name} {d.dosage}
                <span className="muted"> · phụ trách: {d.primaryNurseName || 'chưa giao'}</span>
              </li>
            ))}
          </ul>
          <Link to="/doses" className="btn btn-link">Mở Thuốc hôm nay</Link>
        </>
      )}
      {showVitals && gaps.noVitals.length > 0 && (
        <>
          <h3>Chưa đo chỉ số ({gaps.noVitals.length})</h3>
          <ul className="carelog-gap-list">
            {gaps.noVitals.map((r) => (
              <li key={r.residentId}>
                <Link to={`/residents/${r.residentId}`}>{r.residentName}</Link>
                {r.bedCode && <span className="muted"> · {r.bedCode}</span>}
                <span className="muted"> · phụ trách: {r.primaryNurseName || 'chưa giao'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Summary({ rows, onPick }) {
  return (
    <div className="card">
      <h2 className="h2">Tổng hợp theo nhân viên</h2>
      <div className="table-scroll">
        <table className="table carelog-summary">
          <thead>
            <tr>
              <th>Nhân viên</th><th>Cho uống</th><th>Từ chối</th><th>Bỏ lỡ</th><th>Chỉ số</th><th>Ghi chú</th><th>Gọi GĐ</th><th>Ảnh</th><th>Sửa / xóa</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId}>
                <td><button className="btn btn-link" onClick={() => onPick(r.userId)}>{r.fullName}</button><div className="muted small">{ROLE_LABELS[r.role]}</div></td>
                <td>{r.dosesGiven}</td>
                <td className={r.dosesRefused ? 'warn' : ''}>{r.dosesRefused}</td>
                <td className={r.dosesMissed ? 'warn' : ''}>{r.dosesMissed}</td>
                <td>{r.vitals}</td><td>{r.notes}</td><td>{r.calls}</td><td>{r.photos}</td><td>{r.changes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Entry({ item, showActor }) {
  return (
    <li className={`carelog-entry carelog-${item.type}`}>
      <time>{timeOf(item.at)}</time>
      <div>
        <div className="carelog-head">
          <span className="badge">{TYPE_LABEL[item.type]}</span>
          {item.residentId && item.residentName && (
            <Link to={`/residents/${item.residentId}`}>{item.residentName}</Link>
          )}
          {item.bedCode && <span className="muted small">{item.bedCode}</span>}
          {showActor && <span className="muted small">· {item.actorName || 'Hệ thống'}{item.actorRole ? ` (${ROLE_LABELS[item.actorRole]})` : ''}</span>}
        </div>
        <Detail item={item} />
      </div>
    </li>
  );
}

function Detail({ item }) {
  switch (item.type) {
    case 'doses':
      return (
        <p>
          <strong className={item.status === 'given' ? '' : 'warn'}>{DOSE_STATUS[item.status]}</strong>: {item.medicine} {item.dosage}, liều {timeOf(item.scheduledFor)} ngày {formatDate(item.scheduledFor)}
          {item.note && <span className="muted"> · {item.note}</span>}
        </p>
      );
    case 'vitals':
      return <p>{vitalsText(item)}{timeOf(item.measuredAt) !== timeOf(item.at) || String(item.measuredAt).slice(0, 10) !== String(item.at).slice(0, 10) ? <span className="muted"> · đo lúc {formatDate(item.measuredAt, true)}</span> : null}</p>;
    case 'notes':
      return (
        <p>
          <span className="muted">{NOTE_CATEGORY[item.category]}{item.visibleToFamily ? ' · gia đình xem được' : ''}{item.edited ? ` · đã sửa ${formatDate(item.updatedAt, true)}` : ''}: </span>
          {item.note}
        </p>
      );
    case 'calls':
      return <p>Gọi {item.contactName}: {CALL_REASON[item.reason]} · <strong>{CALL_OUTCOME[item.outcome]}</strong>{item.note && <span className="muted"> · {item.note}</span>}</p>;
    case 'photos':
      return <p>Đăng ảnh sinh hoạt cho gia đình.</p>;
    case 'changes': {
      const c = describeChange(item);
      return (
        <div>
          <p><strong>{c.title}</strong></p>
          {c.rows.length > 0 && (
            <dl className="carelog-diff">
              {c.rows.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.before !== undefined && <del>{r.before}</del>}{r.before !== undefined && r.after !== undefined && ' → '}{r.after !== undefined && <ins>{r.after}</ins>}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      );
    }
    default:
      return null;
  }
}

function vitalsText(v) {
  const parts = [];
  if (v.bpSystolic != null) parts.push(`HA ${v.bpSystolic}/${v.bpDiastolic ?? '?'}`);
  if (v.pulse != null) parts.push(`mạch ${v.pulse}`);
  if (v.temperatureC != null) parts.push(`${v.temperatureC}°C`);
  if (v.spo2 != null) parts.push(`SpO₂ ${v.spo2}%`);
  if (v.weightKg != null) parts.push(`${v.weightKg} kg`);
  if (v.bloodSugarMmol != null) parts.push(`đường huyết ${v.bloodSugarMmol}`);
  return parts.join(' · ') || 'Đo chỉ số';
}
