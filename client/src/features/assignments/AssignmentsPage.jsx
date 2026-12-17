import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { assignmentsApi } from '../../api/assignments.js';
import { roomsApi } from '../../api/rooms.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { useAuth } from '../../hooks/useAuth.jsx';
import { can } from '../../utils/permissions.js';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { Badge } from '../../components/Badge.jsx';
import { Modal } from '../../components/Modal.jsx';
import { FALL_RISK, STATUS } from '../../utils/labels.js';
import { ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import { EMPTY_FILTERS, flatten, groupByNurse, groupByRoom, locLabel, locationOptions, matches } from './filterAssignments.js';
import './assignments.css';

/**
 * "Phân công điều dưỡng" (option A, table by room): one compact table of every
 * resident living here, grouped by room or by nurse. Change one nurse from the
 * row's dropdown, or tick rows / whole groups and use the green bar on top.
 * Nurse chips above the table show each load and filter the table when clicked.
 * Going over the target needs a confirmation; Admins can change the target here.
 */
export default function AssignmentsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch(() => assignmentsApi.overview(), []);
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState(() => new Set());
  const [pending, setPending] = useState(null); // { residentIds, nurseId, warning } waiting for confirmation
  const [busy, setBusy] = useState(false);
  const [targetOpen, setTargetOpen] = useState(false);

  // Filters and the view live in the URL so they survive refresh and the back button.
  const filters = Object.fromEntries(Object.keys(EMPTY_FILTERS).map((k) => [k, params.get(k) ?? '']));
  const view = params.get('view') === 'nurse' ? 'nurse' : 'room';
  const setParam = (key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const clearFilters = () => setParams(view === 'nurse' ? { view } : {}, { replace: true });
  const hasFilters = Object.values(filters).some(Boolean);

  const allRows = useMemo(() => (data ? flatten(data.rooms) : []), [data]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  const rows = allRows.filter((r) => matches(r, filters));
  const nursesShown = filters.nurse && filters.nurse !== 'none' ? data.nurses.filter((n) => String(n.id) === filters.nurse) : filters.nurse === 'none' ? [] : data.nurses;
  const groups = view === 'nurse' ? groupByNurse(rows, nursesShown) : groupByRoom(rows);
  const locations = locationOptions(allRows);
  const nurseName = (id) => data.nurses.find((n) => n.id === id)?.fullName;
  const canSetTarget = can(user, 'rooms.manage');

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
      }
      setSelected((prev) => { const next = new Set(prev); residentIds.forEach((id) => next.delete(id)); return next; });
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
      <div className="page-header assign-header">
        <div>
          <h1>Phân công điều dưỡng</h1>
          <p className="muted small">{allRows.length} người đang ở · mục tiêu {data.target} người / điều dưỡng · mọi điều dưỡng vẫn xem được tất cả hồ sơ</p>
        </div>
        {canSetTarget && <button className="btn btn-secondary" onClick={() => setTargetOpen(true)}>⚙ Mục tiêu: {data.target}</button>}
      </div>

      {data.nurses.length === 0 && <Alert type="info">Chưa có tài khoản điều dưỡng nào đang hoạt động. Quản trị viên tạo tài khoản trong mục Tài khoản.</Alert>}

      <div className="load-chips" role="group" aria-label="Số người mỗi điều dưỡng phụ trách. Bấm để lọc.">
        {data.nurses.map((n) => {
          const on = filters.nurse === String(n.id);
          const tone = n.residentCount > data.target ? ' over' : n.residentCount === data.target ? ' full' : '';
          return (
            <button key={n.id} type="button" aria-pressed={on} className={`load-chip${on ? ' on' : ''}${tone}`}
              title={`${n.fullName} · ${ROLE_LABELS[n.role]}`} onClick={() => setParam('nurse', on ? '' : String(n.id))}>
              <Avatar name={n.fullName} src={n.photoUrl} size="xs" />
              <span className="name">{n.fullName}</span>
              <b>{n.residentCount}/{data.target}</b>
            </button>
          );
        })}
        <button type="button" aria-pressed={filters.nurse === 'none'}
          className={`load-chip unassigned${filters.nurse === 'none' ? ' on' : ''}${data.unassignedCount ? ' has' : ''}`}
          onClick={() => setParam('nurse', filters.nurse === 'none' ? '' : 'none')}>
          <b>{data.unassignedCount}</b> chưa phân công
        </button>
      </div>

      <div className="assign-table card">
        {selected.size > 0 ? (
          <BulkBar count={selected.size} nurses={data.nurses} target={data.target} busy={busy}
            onAssign={(nurseId) => save([...selected], nurseId)} onClear={() => setSelected(new Set())} />
        ) : (
          <div className="assign-toolbar">
            <input className="input search" type="search" placeholder="Tìm tên, phòng hoặc giường…" aria-label="Tìm kiếm"
              value={filters.q} onChange={(e) => setParam('q', e.target.value)} />
            <select className="input" aria-label="Lọc theo khu và tầng" value={filters.loc} onChange={(e) => setParam('loc', e.target.value)}>
              <option value="">Mọi khu · tầng</option>
              {locations.map((l) => <option key={l} value={l}>{locLabel(l)}</option>)}
            </select>
            <select className="input" aria-label="Lọc theo lưu ý" value={filters.flag} onChange={(e) => setParam('flag', e.target.value)}>
              <option value="">Mọi lưu ý</option>
              <option value="hospital">{STATUS.hospital}</option>
              <option value="fall_high">Té ngã: cao</option>
              <option value="fall_medium">Té ngã: trung bình trở lên</option>
            </select>
            {hasFilters && <button className="btn btn-link" onClick={clearFilters}>Xóa lọc</button>}
            <div className="view-toggle" role="tablist" aria-label="Cách nhóm">
              {[['room', 'Theo phòng'], ['nurse', 'Theo điều dưỡng']].map(([v, label]) => (
                <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''}
                  onClick={() => setParam('view', v === 'room' ? '' : v)}>{label}</button>
              ))}
            </div>
          </div>
        )}

        {allRows.length === 0 ? (
          <EmptyState title="Chưa có người cao tuổi đang ở" />
        ) : rows.length === 0 && view === 'room' ? (
          <EmptyState title="Không có ai khớp bộ lọc" action={<button className="btn btn-secondary" onClick={clearFilters}>Xóa lọc</button>} />
        ) : (
          <table className="assign-grid">
            <thead>
              <tr>
                <th className="ag-cb"><input type="checkbox" aria-label="Chọn tất cả đang hiển thị" checked={allShownSelected} disabled={!shownIds.length}
                  onChange={(e) => toggle(shownIds, e.target.checked)} /></th>
                <th className="ag-bed">Giường</th>
                <th>Người cao tuổi</th>
                <th className="ag-flags">Lưu ý</th>
                <th className="ag-nurse">Điều dưỡng phụ trách</th>
              </tr>
            </thead>
            {groups.map((g) => {
              const ids = g.rows.map((r) => r.id);
              const groupSelected = ids.length > 0 && ids.every((id) => selected.has(id));
              return (
                <tbody key={g.key}>
                  <tr className={`group-row${g.unassigned ? ' warn' : ''}`}>
                    <td className="ag-cb"><input type="checkbox" aria-label={`Chọn ${g.title}`} checked={groupSelected} disabled={!ids.length}
                      onChange={(e) => toggle(ids, e.target.checked)} /></td>
                    <td colSpan={4}>
                      {g.nurse && <Avatar name={g.nurse.fullName} src={g.nurse.photoUrl} size="xs" />}
                      <strong>{g.title}</strong>
                      <span className="muted"> · {g.nurse ? `${g.nurse.residentCount}/${data.target} người` : g.sub ? `${g.sub} · ${g.rows.length} người` : `${g.rows.length} người`}</span>
                    </td>
                  </tr>
                  {g.rows.length === 0 && <tr><td /><td colSpan={4} className="muted small">Chưa phụ trách ai.</td></tr>}
                  {g.rows.map((r) => (
                    <tr key={r.id} className={selected.has(r.id) ? 'selected' : ''}>
                      <td className="ag-cb"><input type="checkbox" aria-label={`Chọn ${r.fullName}`} checked={selected.has(r.id)}
                        onChange={(e) => toggle([r.id], e.target.checked)} /></td>
                      <td className="ag-bed">{r.bedCode ?? '—'}</td>
                      <td className="ag-who"><Link to={`/residents/${r.id}`}>{r.fullName}</Link></td>
                      <td className="ag-flags">
                        {r.status === 'hospital' && <Badge value="hospital" label={STATUS.hospital} />}
                        {r.fallRisk && r.fallRisk !== 'low' && <Badge value={r.fallRisk} label={`Té ngã: ${FALL_RISK[r.fallRisk].toLowerCase()}`} />}
                      </td>
                      <td className="ag-nurse">
                        <select className={`input nurse-select${r.primaryNurseId ? '' : ' empty'}`} aria-label={`Điều dưỡng phụ trách ${r.fullName}`} disabled={busy}
                          value={r.primaryNurseId ?? ''} onChange={(e) => save([r.id], e.target.value ? Number(e.target.value) : null)}>
                          <option value="">Chưa phân công</option>
                          {data.nurses.map((n) => <option key={n.id} value={n.id}>{n.fullName} ({n.residentCount}/{data.target})</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        )}
      </div>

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

      {canSetTarget && (
        <TargetModal open={targetOpen} target={data.target} onClose={() => setTargetOpen(false)}
          onSaved={(t) => { setTargetOpen(false); toast(`Đã đổi mục tiêu thành ${t} người / điều dưỡng.`); reload(); }} />
      )}
    </section>
  );
}

/** Replaces the toolbar once rows are ticked: give them all to one nurse. */
function BulkBar({ count, nurses, target, busy, onAssign, onClear }) {
  const [nurseId, setNurseId] = useState('');
  return (
    <div className="bulk-bar" role="region" aria-label="Phân công người đã chọn">
      <strong>Đã chọn {count}</strong>
      <select className="input" aria-label="Giao cho điều dưỡng" value={nurseId} onChange={(e) => setNurseId(e.target.value)}>
        <option value="">Giao cho…</option>
        {nurses.map((n) => <option key={n.id} value={n.id}>{n.fullName} ({n.residentCount}/{target})</option>)}
        <option value="none">Bỏ phân công</option>
      </select>
      <button className="btn" disabled={busy || !nurseId} onClick={() => onAssign(nurseId === 'none' ? null : Number(nurseId))}>Giao</button>
      <button className="btn btn-link" onClick={onClear}>Hủy chọn</button>
    </div>
  );
}

/** Admin only: how many residents one nurse should look after (1–30). */
function TargetModal({ open, target, onClose, onSaved }) {
  const [value, setValue] = useState(String(target));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 30) { setErr('Nhập số nguyên từ 1 đến 30.'); return; }
    setSaving(true);
    try {
      await roomsApi.saveSettings({ nurseTarget: n });
      onSaved(n);
    } catch (error) {
      setErr(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal open={open} title="Mục tiêu phân công" onClose={onClose}>
      <form className="target-form" onSubmit={submit} noValidate>
        <label htmlFor="nurse-target">Số người tối đa cho mỗi điều dưỡng</label>
        <input id="nurse-target" className={`input${err ? ' input-invalid' : ''}`} type="number" min="1" max="30" value={value}
          onChange={(e) => { setValue(e.target.value); setErr(''); }} aria-describedby="nurse-target-hint" />
        <p id="nurse-target-hint" className={err ? 'field-error small' : 'muted small'}>{err || 'Vượt mục tiêu vẫn giao được, sau khi xác nhận. Đổi ở đây hoặc trong Phòng & giường → Cài đặt.'}</p>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={saving}>Lưu</button>
        </div>
      </form>
    </Modal>
  );
}
