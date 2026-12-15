import { useState } from 'react';
import { Link } from 'react-router-dom';
import { assignmentsApi } from '../../api/assignments.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { GENDER, ROOM_TYPE, STATUS } from '../../utils/labels.js';
import { ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import { Avatar } from '../../components/Avatar.jsx';
import './assignments.css';

/**
 * "Phân công điều dưỡng": the Head nurse gives each resident a primary nurse,
 * one at a time or a whole room at once. Over the target (8) needs a confirmation.
 */
export default function AssignmentsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => assignmentsApi.overview(), []);
  const [pending, setPending] = useState(null); // { kind, id, nurseId, warning } waiting for confirmation
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  const nurseName = (id) => data.nurses.find((n) => n.id === id)?.fullName;

  async function save(kind, id, nurseId, acknowledgeOverTarget = false) {
    setBusy(true);
    try {
      if (kind === 'room') {
        const { changed } = await assignmentsApi.assignRoom(id, { nurseId, acknowledgeOverTarget });
        toast(changed ? `Đã giao ${changed} người cho ${nurseName(nurseId)}.` : 'Cả phòng đã do điều dưỡng này phụ trách.');
      } else {
        await assignmentsApi.assignResident(id, { nurseId, acknowledgeOverTarget });
        toast(nurseId ? `Đã giao cho ${nurseName(nurseId)}.` : 'Đã bỏ điều dưỡng phụ trách.');
      }
      setPending(null);
      reload();
    } catch (err) {
      if (err.code === 'OVER_TARGET') setPending({ kind, id, nurseId, warning: err.details });
      else toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <h1>Phân công điều dưỡng</h1>
      </div>
      <p className="muted">Mỗi người cao tuổi có một điều dưỡng phụ trách chính. Mục tiêu: tối đa {data.target} người cho mỗi điều dưỡng. Mọi điều dưỡng vẫn xem được hồ sơ của tất cả.</p>

      <div className="nurse-load">
        {data.nurses.map((n) => (
          <div key={n.id} className={`card nurse-card${n.residentCount > data.target ? ' over' : ''}`}>
            <div className="nurse-head">
              <Avatar name={n.fullName} src={n.photoUrl} size="sm" />
              <div><strong>{n.fullName}</strong><div className="muted small">{ROLE_LABELS[n.role]}</div></div>
            </div>
            <span className="nurse-count">{n.residentCount} / {data.target}</span>
            <div className="load-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (n.residentCount / data.target) * 100)}%` }} /></div>
            <Link to={`/residents?nurseId=${n.id}`} className="btn btn-link">Xem danh sách</Link>
          </div>
        ))}
        <div className={`card nurse-card${data.unassignedCount ? ' unassigned' : ''}`}>
          <strong>Chưa phân công</strong>
          <span className="muted">người cao tuổi</span>
          <span className="nurse-count">{data.unassignedCount}</span>
          {data.unassignedCount > 0 && <Link to="/residents?nurseId=none" className="btn btn-link">Xem danh sách</Link>}
        </div>
      </div>

      {pending && (
        <div className="warning-box" role="alert">
          <p><strong>{pending.warning.nurse}</strong> sẽ phụ trách {pending.warning.count} người, vượt mục tiêu {pending.warning.target}. Vẫn giao?</p>
          <div className="actions">
            <button className="btn btn-secondary" onClick={() => setPending(null)}>Hủy</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => save(pending.kind, pending.id, pending.nurseId, true)}>Vẫn giao</button>
          </div>
        </div>
      )}

      {data.nurses.length === 0 && <Alert type="info">Chưa có tài khoản điều dưỡng nào đang hoạt động. Quản trị viên tạo tài khoản trong mục Tài khoản.</Alert>}

      {data.rooms.length === 0 ? (
        <EmptyState title="Chưa có người cao tuổi đang ở" />
      ) : (
        <div className="assign-rooms">
          {data.rooms.map((room) => (
            <article key={room.key} className="card assign-room">
              <header>
                <h2>{room.roomCode ?? 'Chưa xếp giường'} {room.roomType && <span className="muted">· {ROOM_TYPE[room.roomType]}</span>}</h2>
                {room.roomId && data.nurses.length > 0 && (
                  <RoomAssign nurses={data.nurses} disabled={busy} onAssign={(nurseId) => save('room', room.roomId, nurseId)} />
                )}
              </header>
              <ul>
                {room.residents.map((r) => (
                  <li key={r.id}>
                    <div>
                      <Link to={`/residents/${r.id}`}><strong>{r.fullName}</strong></Link>
                      <span className="muted"> · {r.bedCode ?? 'chưa có giường'} · {GENDER[r.gender]}{r.status !== 'active' ? ` · ${STATUS[r.status]}` : ''}</span>
                    </div>
                    <select className="input" aria-label={`Điều dưỡng phụ trách ${r.fullName}`} disabled={busy}
                      value={r.primaryNurseId ?? ''} onChange={(e) => save('resident', r.id, e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Chưa phân công</option>
                      {data.nurses.map((n) => <option key={n.id} value={n.id}>{n.fullName} ({n.residentCount})</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function RoomAssign({ nurses, disabled, onAssign }) {
  const [nurseId, setNurseId] = useState('');
  return (
    <div className="room-assign">
      <select className="input" aria-label="Giao cả phòng cho" value={nurseId} onChange={(e) => setNurseId(e.target.value)}>
        <option value="">Giao cả phòng cho…</option>
        {nurses.map((n) => <option key={n.id} value={n.id}>{n.fullName}</option>)}
      </select>
      <button className="btn btn-secondary" disabled={disabled || !nurseId} onClick={() => onAssign(Number(nurseId))}>Giao</button>
    </div>
  );
}
