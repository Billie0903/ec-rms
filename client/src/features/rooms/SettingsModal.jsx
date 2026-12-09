import { useState } from 'react';
import { roomsApi } from '../../api/rooms.js';
import { useToast } from '../../hooks/useToast.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Alert } from '../../components/StateViews.jsx';
import { errorMessage } from '../../utils/messages.js';
import { validateSettings } from '../../validation/room.js';

/** Admin: room limit and licensed capacity. */
export default function SettingsModal({ open, settings, onClose, onSaved }) {
  return (
    <Modal open={open} title="Cài đặt" onClose={onClose}>
      <SettingsForm settings={settings} onClose={onClose} onSaved={onSaved} />
    </Modal>
  );
}

function SettingsForm({ settings, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ maxRooms: String(settings.maxRooms), licensedCapacity: String(settings.licensedCapacity), nurseTarget: String(settings.nurseTarget) });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const found = validateSettings(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true); setFormError('');
    try {
      await roomsApi.saveSettings({ maxRooms: Number(form.maxRooms), licensedCapacity: Number(form.licensedCapacity), nurseTarget: Number(form.nurseTarget) });
      toast('Đã lưu cài đặt.');
      onSaved();
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const field = (name) => ({ name, value: form[name], error: errors[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

  return (
      <form onSubmit={submit} noValidate>
        <Alert>{formError}</Alert>
        <FormField label="Số phòng tối đa" type="number" min="1" hint="Không thể thấp hơn số phòng đang mở." required {...field('maxRooms')} />
        <FormField label="Công suất theo giấy phép (người)" type="number" min="1" required {...field('licensedCapacity')} />
        <FormField label="Mục tiêu người cao tuổi / điều dưỡng" type="number" min="1" max="30"
          hint="Vượt mục tiêu vẫn giao được, sau khi xác nhận." required {...field('nurseTarget')} />
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
  );
}
