import { useMemo, useState } from 'react';
import { roomsApi } from '../../api/rooms.js';
import { useToast } from '../../hooks/useToast.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { GENDER, ROOM_TYPE, options } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { groupRooms } from './groupRooms.js';
import './rooms.css';

/**
 * Put a resident in a free bed, or move them. Families choose the room in person;
 * staff record the choice here. A room shared with another gender asks once more.
 */
export default function PlacementModal({ open, resident, onClose, onPlaced }) {
  return (
    <Modal open={open} title={resident.bedCode ? `Chuyển giường cho ${resident.fullName}` : `Xếp giường cho ${resident.fullName}`}
      onClose={onClose} className="modal-wide">
      <PlacementForm resident={resident} onClose={onClose} onPlaced={onPlaced} />
    </Modal>
  );
}

function PlacementForm({ resident, onClose, onPlaced }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => roomsApi.overview(), []);
  const [type, setType] = useState('');
  const [bed, setBed] = useState(null); // { id, code, roomId }
  const [note, setNote] = useState('');
  const [genderMix, setGenderMix] = useState(null); // roommates of another gender, after the server warned
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const rooms = useMemo(() => (data?.rooms ?? [])
    .filter((r) => r.status === 'open' && (!type || r.roomType === type))
    .map((r) => ({ ...r, freeBeds: r.beds.filter((b) => b.status === 'in_service' && !b.occupant) }))
    .filter((r) => r.freeBeds.length > 0), [data, type]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  async function submit(acknowledgeGenderMix = false) {
    setSaving(true); setFormError('');
    try {
      const updated = await roomsApi.place(resident.id, { bedId: bed.id, note, acknowledgeGenderMix });
      toast(`Đã xếp ${resident.fullName} vào giường ${updated.bedCode}.`);
      onPlaced(updated);
    } catch (err) {
      if (err.code === 'GENDER_MIX') setGenderMix(err.details.roommates);
      else {
        setFormError(errorMessage(err));
        if (err.code === 'BED_TAKEN') { setBed(null); reload(); }
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {resident.bedCode && <p className="muted">Hiện ở giường <strong>{resident.bedCode}</strong>. Chọn giường mới bên dưới.</p>}
      <Alert>{formError}</Alert>

      <select className="input" aria-label="Lọc theo loại phòng" value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">Mọi loại phòng</option>
        {options(ROOM_TYPE).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>

      <div className="pick-list">
        {rooms.length === 0 ? (
          <EmptyState title="Không còn giường trống" message={type ? 'Thử loại phòng khác.' : 'Mọi giường đang có người hoặc ngừng sử dụng.'} />
        ) : groupRooms(rooms).map((g) => (
          <div key={g.key}>
            <p className="room-group-title">{g.title}</p>
            {g.rooms.map((room) => {
              const occupants = room.beds.filter((b) => b.occupant).map((b) => b.occupant);
              return (
                <div key={room.id} className="pick-room">
                  <h4>
                    <span>{room.code} <span className="muted">· {ROOM_TYPE[room.roomType]}</span></span>
                    <small className="muted">
                      {occupants.length ? `Đang ở: ${occupants.map((o) => GENDER[o.gender]).join(', ')}` : 'Phòng trống'}
                    </small>
                  </h4>
                  <div className="pick-beds">
                    {room.freeBeds.map((b) => (
                      <button key={b.id} type="button" className="pick-bed" aria-pressed={bed?.id === b.id}
                        onClick={() => { setBed({ id: b.id, code: b.code, roomId: room.id }); setGenderMix(null); setFormError(''); }}>{b.code}</button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <FormField label="Ghi chú (không bắt buộc)" placeholder="VD: gia đình chọn phòng khi tham quan ngày 10/12" value={note}
        onChange={(e) => setNote(e.target.value)} />

      {genderMix && (
        <div className="warning-box" role="alert">
          <strong>Phòng có người khác giới.</strong> Đang ở: {genderMix.map((r) => `${r.fullName} (${GENDER[r.gender]})`).join(', ')}.
          {' '}Nếu gia đình và các cụ đã đồng ý, bạn vẫn có thể xếp. Việc này sẽ được ghi vào nhật ký.
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
        {genderMix ? (
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => submit(true)}>Vẫn xếp vào {bed.code}</button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!bed || saving} onClick={() => submit(false)}>
            {saving ? 'Đang lưu…' : bed ? `Xếp vào ${bed.code}` : 'Chọn một giường'}
          </button>
        )}
      </div>
    </div>
  );
}
