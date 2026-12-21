import { useEffect, useState } from 'react';
import { roomsApi } from '../../api/rooms.js';
import { stockApi } from '../../api/stock.js';
import { Modal } from '../../components/Modal.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, Loading } from '../../components/StateViews.jsx';
import { useToast } from '../../hooks/useToast.jsx';
import { errorMessage } from '../../utils/messages.js';

const LIMITS = {
  restockDays: [1, 60, 'Từ 1 đến 60 ngày.'],
  restockCallHours: [1, 168, 'Từ 1 đến 168 giờ.'],
  expiryWarnDays: [1, 180, 'Từ 1 đến 180 ngày.'],
};

/** Admin: when stock counts as low, how long before a nurse phones the family, and how early to warn about expiry. */
export function StockSettingsModal({ open, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF(null); setErrors({}); setFormError('');
    stockApi.overview().then((d) => setF(Object.fromEntries(Object.entries(d.settings).map(([k, v]) => [k, String(v)])))).catch((err) => setFormError(errorMessage(err)));
  }, [open]);

  const field = (name) => ({ name, value: f[name], error: errors[name], onChange: (e) => setF((x) => ({ ...x, [name]: e.target.value })) });

  async function submit(e) {
    e.preventDefault();
    const found = {};
    for (const [k, [min, max, msg]] of Object.entries(LIMITS)) {
      const n = Number(f[k]);
      if (!Number.isInteger(n) || n < min || n > max) found[k] = msg;
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await roomsApi.saveSettings({ restockDays: Number(f.restockDays), restockCallHours: Number(f.restockCallHours), expiryWarnDays: Number(f.expiryWarnDays) });
      toast('Đã lưu cài đặt kho.');
      onSaved();
      onClose();
    } catch (err) { setFormError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Cài đặt kho">
      <Alert>{formError}</Alert>
      {!f ? (!formError && <Loading />) : (
        <form noValidate onSubmit={submit}>
          <FormField label="Báo sắp hết khi thuốc còn dưới (ngày)" type="number" min="1" max="60" required hint="Áp dụng cho thuốc của từng người. Hàng chung dùng mức tối thiểu của từng mặt hàng." {...field('restockDays')} />
          <FormField label="Gọi gia đình nếu chưa xem thông báo sau (giờ)" type="number" min="1" max="168" required {...field('restockCallHours')} />
          <FormField label="Cảnh báo hạn dùng trước (ngày)" type="number" min="1" max="180" required {...field('expiryWarnDays')} />
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
