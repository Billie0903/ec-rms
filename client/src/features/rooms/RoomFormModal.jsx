import { useState } from 'react';
import { roomsApi } from '../../api/rooms.js';
import { useToast } from '../../hooks/useToast.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Alert } from '../../components/StateViews.jsx';
import { ROOM_TYPE, options } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { validateRoom } from '../../validation/room.js';

const EMPTY = { code: '', name: '', roomType: 'standard', bedCount: '1', floor: '', zone: '', note: '', status: 'open' };

/** Admin: add a room (room = 'new') or edit one, including taking single beds out of service. */
export default function RoomFormModal({ room, onClose, onSaved, onBedChanged }) {
  return (
    <Modal open={Boolean(room)} title={room === 'new' ? 'Thêm phòng' : `Sửa phòng ${room?.code ?? ''}`} onClose={onClose}>
      {room && <RoomForm key={room === 'new' ? 'new' : room.id} room={room} onClose={onClose} onSaved={onSaved} onBedChanged={onBedChanged} />}
    </Modal>
  );
}

function initialForm(room) {
  if (room === 'new') return EMPTY;
  return {
    code: room.code, name: room.name ?? '', roomType: room.roomType, bedCount: String(room.beds.length),
    floor: room.floor ?? '', zone: room.zone ?? '', note: room.note ?? '', status: room.status,
  };
}

function RoomForm({ room, onClose, onSaved, onBedChanged }) {
  const toast = useToast();
  const isNew = room === 'new';
  const [form, setForm] = useState(() => initialForm(room));
  const [beds, setBeds] = useState(isNew ? [] : room.beds);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const found = validateRoom(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true); setFormError('');
    const payload = { ...form, bedCount: Number(form.bedCount), floor: form.floor === '' ? null : Number(form.floor) };
    if (isNew) delete payload.status;
    try {
      if (isNew) await roomsApi.create(payload); else await roomsApi.update(room.id, payload);
      toast(isNew ? `Đã thêm phòng ${payload.code.toUpperCase()}.` : 'Đã lưu phòng.');
      onSaved();
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleBed(bed) {
    const status = bed.status === 'in_service' ? 'out_of_service' : 'in_service';
    try {
      const updated = await roomsApi.updateBed(bed.id, { status });
      setBeds(updated.beds);
      onBedChanged?.();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  const field = (name) => ({ name, value: form[name], error: errors[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

  return (
      <form onSubmit={submit} noValidate>
        <div className="grid-2">
          <FormField label="Mã phòng" placeholder="VD: A205" required {...field('code')} />
          <FormField label="Loại phòng" as="select" options={options(ROOM_TYPE)} required {...field('roomType')} />
          <FormField label="Số giường" type="number" min="0" max="8" hint="0 đến 8. Phòng chưa rõ công năng để 0." required {...field('bedCount')} />
          <FormField label="Tên hiển thị" placeholder="Không bắt buộc" {...field('name')} />
          <FormField label="Tầng" type="number" min="0" {...field('floor')} />
          <FormField label="Khu" placeholder="VD: A" {...field('zone')} />
        </div>
        <FormField label="Ghi chú" as="textarea" {...field('note')} />
        {!isNew && (
          <FormField label="Trạng thái phòng" as="select" options={[{ value: 'open', label: 'Đang mở' }, { value: 'closed', label: 'Đã đóng' }]}
            hint="Chỉ đóng được phòng không còn ai ở." {...field('status')} />
        )}

        {!isNew && beds.length > 0 && (
          <fieldset>
            <legend>Giường</legend>
            <ul className="bed-admin-list">
              {beds.map((b) => (
                <li key={b.id}>
                  <span><strong>{b.code}</strong> {b.occupant ? `· ${b.occupant.fullName}` : ''}</span>
                  <button type="button" className="btn btn-link" onClick={() => toggleBed(b)} disabled={Boolean(b.occupant)}
                    title={b.occupant ? 'Giường đang có người' : undefined}>
                    {b.status === 'in_service' ? 'Ngừng sử dụng' : 'Dùng lại'}
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        {/* Shown next to the buttons: the form is long, so a message at the top would be scrolled away. */}
        <Alert>{formError}</Alert>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
  );
}
