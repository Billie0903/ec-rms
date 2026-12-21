import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { roomsApi } from '../../api/rooms.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { GENDER, ROOM_TYPE, options } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { can } from '../../utils/permissions.js';
import RoomFormModal from './RoomFormModal.jsx';
import RoomLegend from './RoomLegend.jsx';
import RoomTypeBadge from './RoomTypeBadge.jsx';
import SettingsModal from './SettingsModal.jsx';
import { groupRooms } from './groupRooms.js';
import { fold } from '../../utils/fold.js';
import './rooms.css';

export default function RoomsPage() {
  const { user } = useAuth();
  const canManage = can(user, 'rooms.manage');
  const { data, loading, error, reload } = useFetch(() => roomsApi.overview(), []);
  // Filters live in the address, so a view like "Khu A, tầng 2" can be bookmarked or shared.
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const type = params.get('type') ?? '';
  const zone = params.get('khu') ?? '';
  const floor = params.get('tang') ?? '';
  const freeOnly = params.get('trong') === '1';
  const setParam = (key, value) => setParams((p) => { const n = new URLSearchParams(p); if (value) n.set(key, value); else n.delete(key); return n; }, { replace: true });
  const [editing, setEditing] = useState(null); // room object, 'new' or null
  const [settingsOpen, setSettingsOpen] = useState(false);

  const openRooms = useMemo(() => (data?.rooms ?? []).filter((r) => r.status === 'open'), [data]);
  const zones = useMemo(() => [...new Set(openRooms.map((r) => r.zone).filter(Boolean))].sort(), [openRooms]);
  const floors = useMemo(() => [...new Set(openRooms.map((r) => r.floor).filter((f) => f != null))].sort((a, b) => a - b), [openRooms]);
  const fq = fold(q);
  /** Beds whose code or occupant matches the search; a room matches by its own code or name too. */
  const bedHits = (room) => (fq ? room.beds.filter((b) => [b.code, b.occupant?.fullName, b.occupant?.code].some((v) => fold(v).includes(fq))).map((b) => b.id) : []);
  const visible = useMemo(() => openRooms
    .filter((r) => !type || r.roomType === type)
    .filter((r) => !zone || r.zone === zone)
    .filter((r) => !floor || String(r.floor) === floor)
    .filter((r) => !freeOnly || r.beds.some((b) => b.status === 'in_service' && !b.occupant))
    .filter((r) => !fq || fold(r.code).includes(fq) || fold(r.name).includes(fq) || bedHits(r).length > 0),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [openRooms, type, zone, floor, freeOnly, fq]);
  const filtered = Boolean(q || type || zone || floor || freeOnly);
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
        <input className="input search" type="search" aria-label="Tìm phòng, giường hoặc người cao tuổi"
          placeholder="Tìm phòng, giường, tên hoặc mã người cao tuổi…" value={q} onChange={(e) => setParam('q', e.target.value)} />
        {zones.length > 0 && (
          <select className="input" aria-label="Lọc theo khu" value={zone} onChange={(e) => setParam('khu', e.target.value)}>
            <option value="">Mọi khu</option>
            {zones.map((z) => <option key={z} value={z}>Khu {z}</option>)}
          </select>
        )}
        {floors.length > 0 && (
          <select className="input" aria-label="Lọc theo tầng" value={floor} onChange={(e) => setParam('tang', e.target.value)}>
            <option value="">Mọi tầng</option>
            {floors.map((f) => <option key={f} value={String(f)}>Tầng {f}</option>)}
          </select>
        )}
        <select className="input" aria-label="Lọc theo loại phòng" value={type} onChange={(e) => setParam('type', e.target.value)}>
          <option value="">Mọi loại phòng</option>
          {options(ROOM_TYPE).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <label className="checkbox">
          <input type="checkbox" checked={freeOnly} onChange={(e) => setParam('trong', e.target.checked ? '1' : '')} /> Chỉ phòng còn giường trống
        </label>
        {filtered && <button className="btn btn-link" onClick={() => setParams({}, { replace: true })}>Bỏ lọc</button>}
        <RoomLegend />
      </div>

      {visible.length === 0 ? (
        <EmptyState title="Không có phòng phù hợp" message={filtered ? 'Thử từ khóa khác hoặc bỏ bộ lọc.' : 'Chưa có phòng nào. Quản trị viên có thể thêm phòng.'} />
      ) : groupRooms(visible).map((g) => (
        <div key={g.key} className="room-group">
          <h2 className="room-group-title">{g.title}</h2>
          <div className="room-grid">
            {g.rooms.map((room) => <RoomCard key={room.id} room={room} highlight={bedHits(room)} onEdit={canManage ? () => setEditing(room) : null} />)}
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

export function RoomCard({ room, onEdit, highlight = [] }) {
  const free = room.beds.filter((b) => b.status === 'in_service' && !b.occupant).length;
  return (
    <article className="card room-card">
      <header className="room-card-header">
        <div>
          <h3>{room.code}</h3>
          <RoomTypeBadge type={room.roomType} />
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
          {room.beds.map((bed) => <BedChip key={bed.id} bed={bed} hit={highlight.includes(bed.id)} />)}
        </ul>
      )}
    </article>
  );
}

function BedChip({ bed, hit }) {
  const state = bed.status === 'out_of_service' ? 'out' : bed.occupant ? 'occupied' : 'free';
  return (
    <li className={`bed bed-${state}${hit ? ' bed-hit' : ''}`} title={bed.note || undefined}>
      <span className="bed-code">{bed.code}</span>
      {state === 'occupied' && (
        <Link to={`/residents/${bed.occupant.id}`} className="bed-occupant">
          {bed.occupant.fullName} <span className="muted">({GENDER[bed.occupant.gender]}{bed.occupant.code ? ` · ${bed.occupant.code}` : ''})</span>
        </Link>
      )}
      {state === 'free' && <span className="bed-state">Trống</span>}
      {state === 'out' && <span className="bed-state">Ngừng sử dụng{bed.note ? `: ${bed.note}` : ''}</span>}
    </li>
  );
}
