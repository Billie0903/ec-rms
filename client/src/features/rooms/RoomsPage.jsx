import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { roomsApi } from '../../api/rooms.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { GENDER, ROOM_TYPE, options } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { can } from '../../utils/permissions.js';
import RoomFormModal from './RoomFormModal.jsx';
import SettingsModal from './SettingsModal.jsx';
import { groupRooms } from './groupRooms.js';
import './rooms.css';

export default function RoomsPage() {
  const { user } = useAuth();
  const canManage = can(user, 'rooms.manage');
  const { data, loading, error, reload } = useFetch(() => roomsApi.overview(), []);
  const [type, setType] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [editing, setEditing] = useState(null); // room object, 'new' or null
  const [settingsOpen, setSettingsOpen] = useState(false);

  const visible = useMemo(() => (data?.rooms ?? [])
    .filter((r) => r.status === 'open')
    .filter((r) => !type || r.roomType === type)
    .filter((r) => !freeOnly || r.beds.some((b) => b.status === 'in_service' && !b.occupant)), [data, type, freeOnly]);
  const closed = (data?.rooms ?? []).filter((r) => r.status === 'closed');

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  const { totals, settings } = data;
  const living = totals.occupied;

  return (
    <section>
      <div className="page-header">
        <h1>Phòng &amp; giường</h1>
        {canManage && (
          <div className="header-actions">
            <button className="btn btn-secondary" onClick={() => setSettingsOpen(true)}>Cài đặt</button>
            <button className="btn btn-primary" onClick={() => setEditing('new')} disabled={totals.rooms >= settings.maxRooms}
              title={totals.rooms >= settings.maxRooms ? 'Đã đạt giới hạn phòng' : undefined}>+ Thêm phòng</button>
          </div>
        )}
      </div>

      <div className="room-stats">
        <Stat label="Đang ở" value={`${living} / ${settings.licensedCapacity}`} hint="người, theo giấy phép" />
        <Stat label="Giường trống" value={totals.free} hint={`trên ${totals.beds} giường đang dùng`} />
        <Stat label="Phòng" value={`${totals.rooms} / ${settings.maxRooms}`} hint="phòng đang mở / giới hạn" />
        <Stat label="Ngừng sử dụng" value={totals.outOfService} hint="giường" />
      </div>

      <div className="toolbar card">
        <select className="input" aria-label="Lọc theo loại phòng" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Mọi loại phòng</option>
          {options(ROOM_TYPE).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <label className="checkbox">
          <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> Chỉ phòng còn giường trống
        </label>
        {/* Teammate piece: the colour key (RoomLegend) goes here. See docs/TEAM_GUIDE.md. */}
      </div>

      {visible.length === 0 ? (
        <EmptyState title="Không có phòng phù hợp" message={type || freeOnly ? 'Thử bỏ bộ lọc.' : 'Chưa có phòng nào. Quản trị viên có thể thêm phòng.'} />
      ) : groupRooms(visible).map((g) => (
        <div key={g.key} className="room-group">
          <h2 className="room-group-title">{g.title}</h2>
          <div className="room-grid">
            {g.rooms.map((room) => <RoomCard key={room.id} room={room} onEdit={canManage ? () => setEditing(room) : null} />)}
          </div>
        </div>
      ))}

      {canManage && closed.length > 0 && (
        <details className="room-closed">
          <summary>Phòng đã đóng ({closed.length})</summary>
          <ul>{closed.map((r) => <li key={r.id}>{r.code} <button className="btn btn-link" onClick={() => setEditing(r)}>Sửa</button></li>)}</ul>
        </details>
      )}

      <RoomFormModal room={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} onBedChanged={reload} />
      <SettingsModal open={settingsOpen} settings={settings} onClose={() => setSettingsOpen(false)} onSaved={() => { setSettingsOpen(false); reload(); }} />
    </section>
  );
}

function Stat({ label, value, hint }) {
  return (
    <div className="card room-stat">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <small className="muted">{hint}</small>
    </div>
  );
}

export function RoomCard({ room, onEdit }) {
  const free = room.beds.filter((b) => b.status === 'in_service' && !b.occupant).length;
  return (
    <article className="card room-card">
      <header className="room-card-header">
        <div>
          <h3>{room.code}</h3>
          {/* Teammate piece: replace this text with <RoomTypeBadge type={room.roomType} />. */}
          <span className="muted room-type">{ROOM_TYPE[room.roomType]}</span>
          {room.name && <span className="muted"> · {room.name}</span>}
        </div>
        <div className="room-card-side">
          <span className="muted">{room.beds.length ? `${free}/${room.beds.length} trống` : 'Chưa có giường'}</span>
          {onEdit && <button className="btn btn-link" onClick={onEdit}>Sửa</button>}
        </div>
      </header>
      {room.note && <p className="room-note">{room.note}</p>}
      {room.beds.length > 0 && (
        <ul className="bed-list">
          {room.beds.map((bed) => <BedChip key={bed.id} bed={bed} />)}
        </ul>
      )}
    </article>
  );
}

function BedChip({ bed }) {
  const state = bed.status === 'out_of_service' ? 'out' : bed.occupant ? 'occupied' : 'free';
  return (
    <li className={`bed bed-${state}`} title={bed.note || undefined}>
      <span className="bed-code">{bed.code}</span>
      {state === 'occupied' && (
        <Link to={`/residents/${bed.occupant.id}`} className="bed-occupant">
          {bed.occupant.fullName} <span className="muted">({GENDER[bed.occupant.gender]})</span>
        </Link>
      )}
      {state === 'free' && <span className="bed-state">Trống</span>}
      {state === 'out' && <span className="bed-state">Ngừng sử dụng{bed.note ? `: ${bed.note}` : ''}</span>}
    </li>
  );
}
