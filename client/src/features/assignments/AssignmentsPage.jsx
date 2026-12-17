import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { assignmentsApi } from '../../api/assignments.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { Badge } from '../../components/Badge.jsx';
import { Modal } from '../../components/Modal.jsx';
import { FALL_RISK, GENDER, ROOM_TYPE, STATUS, options } from '../../utils/labels.js';
import { ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import { EMPTY_FILTERS, flatten, groupRows, locationOptions, matches, roomCoverage } from './filterAssignments.js';
import './assignments.css';

/**
 * "Phân công điều dưỡng": the Head nurse gives each resident a primary nurse.
 * Left: each nurse's load (click one to see only their residents).
 * Right: filters, then residents grouped by khu → tầng → phòng. Tick residents
 * (or a whole room) and give them to one nurse from the bar at the bottom.
 * Going over the target (8) needs a confirmation.
 */
export default function AssignmentsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => assignmentsApi.overview(), []);
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState(() => new Set());
  const [pending, setPending] = useState(null); // { residentIds, nurseId, warning } waiting for confirmation
  const [busy, setBusy] = useState(false);

  // Filters live in the URL so they survive refresh and the back button.
  const filters = Object.fromEntries(Object.keys(EMPTY_FILTERS).map((k) => [k, params.get(k) ?? '']));
  const setFilter = (key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const hasFilters = Object.values(filters).some(Boolean);

  const allRows = useMemo(() => (data ? flatten(data.rooms) : []), [data]);
  const rows = allRows.filter((r) => matches(r, filters));
  const sections = groupRows(rows);
  const { zones, floors } = locationOptions(allRows);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  const nurseName = (id) => data.nurses.find((n) => n.id === id)?.fullName;
  const toggle = (ids, on) => setSelected((prev) => {
    const next = new Set(prev);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    return next;
  });
  const shownIds = rows.map((r) => r.id);
  const allShownSelected = shownIds.length > 0 && shownIds.every((id) => selected.has(id));

  async function save(residentIds, nurseId, acknowledgeOverTarget = false) {
    setBusy(true);
    try {
      if (residentIds.length === 1) {
        await assignmentsApi.assignResident(residentIds[0], { nurseId, acknowledgeOverTarget });
        toast(nurseId ? `Đã giao cho ${nurseName(nurseId)}.` : 'Đã bỏ điều dưỡng phụ trách.');
      } else {
        const { changed } = await assignmentsApi.assignMany({ residentIds, nurseId, acknowledgeOverTarget });
        toast(!changed ? 'Không có thay đổi: những người đã chọn đều đã như vậy.'
          : nurseId ? `Đã giao ${changed} người cho ${nurseName(nurseId)}.` : `Đã bỏ điều dưỡng phụ trách của ${changed} người.`);
        setSelected(new Set());
      }
      setPending(null);
      reload();
    } catch (err) {
      if (err.code === 'OVER_TARGET') setPending({ residentIds, nurseId, warning: err.details });
      else toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="assign-page">
      <div className="page-header">
        <h1>Phân công điều dưỡng</h1>
      </div>
      <p className="muted">Mỗi người cao tuổi có một điều dưỡng phụ trách chính, tối đa {data.target} người cho mỗi điều dưỡng. Mọi điều dưỡng vẫn xem được hồ sơ của tất cả.</p>

      {data.nurses.length === 0 && <Alert type="info">Chưa có tài khoản điều dưỡng nào đang hoạt động. Quản trị viên tạo tài khoản trong mục Tài khoản.</Alert>}

      <div className="assign-layout">
        <aside className="nurse-panel" aria-label="Số người mỗi điều dưỡng phụ trách">
          <h2 className="panel-title">Điều dưỡng</h2>
          <div className="nurse-list">
            {data.nurses.map((n) => {
              const active = filters.nurse === String(n.id);
              return (
                <button key={n.id} type="button" aria-pressed={active}
                  className={`nurse-chip${active ? ' active' : ''}${n.residentCount > data.target ? ' over' : ''}`}
                  onClick={() => setFilter('nurse', active ? '' : String(n.id))}>
                  <Avatar name={n.fullName} src={n.photoUrl} size="sm" />
                  <span className="nurse-chip-text">
                    <strong>{n.fullName}</strong>
                    <span className="muted small">{ROLE_LABELS[n.role]}</span>
                    <span className="load-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (n.residentCount / data.target) * 100)}%` }} /></span>
                  </span>
                  <span className="nurse-count">{n.residentCount}<span className="muted">/{data.target}</span></span>
                </button>
              );
            })}
            <button type="button" aria-pressed={filters.nurse === 'none'}
              className={`nurse-chip unassigned${filters.nurse === 'none' ? ' active' : ''}${data.unassignedCount ? ' has' : ''}`}
              onClick={() => setFilter('nurse', filters.nurse === 'none' ? '' : 'none')}>
              <span className="avatar-placeholder" aria-hidden="true">?</span>
              <span className="nurse-chip-text"><strong>Chưa phân công</strong><span className="muted small">người cao tuổi</span></span>
              <span className="nurse-count">{data.unassignedCount}</span>
            </button>
          </div>
          <p className="muted small hint">Bấm vào một điều dưỡng để chỉ xem người họ phụ trách.</p>
        </aside>

        <div className="assign-main">
          <div className="toolbar card">
            <input className="input search" type="search" placeholder="Tìm tên, phòng hoặc giường…" aria-label="Tìm kiếm"
              value={filters.q} onChange={(e) => setFilter('q', e.target.value)} />
            <select className="input" aria-label="Lọc theo khu" value={filters.zone} onChange={(e) => setFilter('zone', e.target.value)}>
              <option value="">Mọi khu</option>
              {zones.map((z) => <option key={z} value={z}>{z === 'none' ? 'Chưa rõ khu' : `Khu ${z}`}</option>)}
            </select>
            <select className="input" aria-label="Lọc theo tầng" value={filters.floor} onChange={(e) => setFilter('floor', e.target.value)}>
              <option value="">Mọi tầng</option>
              {floors.map((f) => <option key={f} value={f}>{f === 'none' ? 'Chưa rõ tầng' : `Tầng ${f}`}</option>)}
            </select>
            <select className="input" aria-label="Lọc theo điều dưỡng" value={filters.nurse} onChange={(e) => setFilter('nurse', e.target.value)}>
              <option value="">Mọi điều dưỡng</option>
              <option value="none">Chưa phân công</option>
              {data.nurses.map((n) => <option key={n.id} value={String(n.id)}>{n.fullName}</option>)}
            </select>
            <select className="input" aria-label="Lọc theo tình trạng" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Đang ở và nằm viện</option>
              <option value="active">{STATUS.active}</option>
              <option value="hospital">{STATUS.hospital}</option>
            </select>
            <select className="input" aria-label="Lọc theo nguy cơ té ngã" value={filters.fallRisk} onChange={(e) => setFilter('fallRisk', e.target.value)}>
              <option value="">Mọi nguy cơ té ngã</option>
              {options(FALL_RISK).map((o) => <option key={o.value} value={o.value}>Nguy cơ {o.label.toLowerCase()}</option>)}
            </select>
            {hasFilters && <button className="btn btn-link" onClick={() => setParams({}, { replace: true })}>Xóa bộ lọc</button>}
          </div>

          <div className="assign-summary">
            <label className="checkbox">
              <input type="checkbox" checked={allShownSelected} disabled={!shownIds.length}
                onChange={(e) => toggle(shownIds, e.target.checked)} /> Chọn tất cả đang hiển thị
            </label>
            <span className="muted">Hiển thị {rows.length} / {allRows.length} người</span>
          </div>

          {allRows.length === 0 ? (
            <EmptyState title="Chưa có người cao tuổi đang ở" />
          ) : rows.length === 0 ? (
            <EmptyState title="Không có ai khớp bộ lọc" action={<button className="btn btn-secondary" onClick={() => setParams({}, { replace: true })}>Xóa bộ lọc</button>} />
          ) : (
            sections.map((section) => (
              <div key={section.key} className="assign-section">
                <h2 className="section-title">{section.title}</h2>
                {section.rooms.map((room) => {
                  const roomIds = room.residents.map((r) => r.id);
                  const roomSelected = roomIds.every((id) => selected.has(id));
                  return (
                    <article key={room.key} className="card assign-room">
                      <header>
                        <label className="checkbox room-check">
                          <input type="checkbox" checked={roomSelected} aria-label={`Chọn cả phòng ${room.roomCode ?? ''}`}
                            onChange={(e) => toggle(roomIds, e.target.checked)} />
                          <span className="room-name">{room.roomCode ? `Phòng ${room.roomCode}` : 'Chưa xếp giường'}</span>
                        </label>
                        {room.roomType && <span className="muted small">{ROOM_TYPE[room.roomType]}</span>}
                        <span className="coverage">
                          {roomCoverage(room.residents, nurseName).map((c) => (
                            <span key={c.name} className={`coverage-tag${c.unassigned ? ' warn' : ''}`}>{c.name} · {c.n}</span>
                          ))}
                        </span>
                      </header>
                      <ul>
                        {room.residents.map((r) => (
                          <li key={r.id} className={selected.has(r.id) ? 'selected' : ''}>
                            <input type="checkbox" checked={selected.has(r.id)} aria-label={`Chọn ${r.fullName}`}
                              onChange={(e) => toggle([r.id], e.target.checked)} />
                            <div className="resident-cell">
                              <Link to={`/residents/${r.id}`}><strong>{r.fullName}</strong></Link>
                              <span className="muted small">{r.bedCode ?? 'chưa có giường'} · {GENDER[r.gender]}</span>
                            </div>
                            <div className="tags">
                              {r.status !== 'active' && <Badge value={r.status} label={STATUS[r.status]} />}
                              {r.fallRisk && r.fallRisk !== 'low' && <Badge value={r.fallRisk} label={`Té ngã: ${FALL_RISK[r.fallRisk].toLowerCase()}`} />}
                            </div>
                            <select className={`input nurse-select${r.primaryNurseId ? '' : ' empty'}`} aria-label={`Điều dưỡng phụ trách ${r.fullName}`} disabled={busy}
                              value={r.primaryNurseId ?? ''} onChange={(e) => save([r.id], e.target.value ? Number(e.target.value) : null)}>
                              <option value="">Chưa phân công</option>
                              {data.nurses.map((n) => <option key={n.id} value={n.id}>{n.fullName} ({n.residentCount}/{data.target})</option>)}
                            </select>
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>

      {selected.size > 0 && (
        <BulkBar count={selected.size} nurses={data.nurses} target={data.target} busy={busy}
          onAssign={(nurseId) => save([...selected], nurseId)} onClear={() => setSelected(new Set())} />
      )}

      <Modal open={!!pending} title="Vượt mục tiêu phân công" onClose={() => setPending(null)}>
        {pending && (
          <>
            <p><strong>{pending.warning.nurse}</strong> sẽ phụ trách {pending.warning.count} người, vượt mục tiêu {pending.warning.target}. Vẫn giao?</p>
            <div className="actions">
              <button className="btn btn-secondary" onClick={() => setPending(null)}>Hủy</button>
              <button className="btn btn-primary" disabled={busy} onClick={() => save(pending.residentIds, pending.nurseId, true)}>Vẫn giao</button>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}

/** Sticky bar once residents are ticked: give them all to one nurse. */
function BulkBar({ count, nurses, target, busy, onAssign, onClear }) {
  const [nurseId, setNurseId] = useState('');
  return (
    <div className="bulk-bar" role="region" aria-label="Phân công người đã chọn">
      <strong>Đã chọn {count} người</strong>
      <select className="input" aria-label="Giao cho điều dưỡng" value={nurseId} onChange={(e) => setNurseId(e.target.value)}>
        <option value="">Giao cho…</option>
        {nurses.map((n) => <option key={n.id} value={n.id}>{n.fullName} ({n.residentCount}/{target})</option>)}
        <option value="none">Bỏ phân công</option>
      </select>
      <button className="btn btn-primary" disabled={busy || !nurseId}
        onClick={() => onAssign(nurseId === 'none' ? null : Number(nurseId))}>Giao</button>
      <button className="btn btn-link" onClick={onClear}>Bỏ chọn</button>
    </div>
  );
}
