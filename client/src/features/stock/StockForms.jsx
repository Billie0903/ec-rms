import { useEffect, useMemo, useState } from 'react';
import { stockApi } from '../../api/stock.js';
import { residentsApi } from '../../api/residents.js';
import { Modal } from '../../components/Modal.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert } from '../../components/StateViews.jsx';
import { useToast } from '../../hooks/useToast.jsx';
import { errorMessage } from '../../utils/messages.js';
import { options } from '../../utils/labels.js';
import { SearchPicker } from './SearchPicker.jsx';
import { DISCARD_REASON, KIND, SOURCE, fmtQty, todayIso } from './stockLabels.js';

/** Items and current residents for the pickers, loaded once per page. */
export function useStockLists() {
  const [lists, setLists] = useState({ items: [], residents: [], loaded: false });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([stockApi.items(), residentsApi.list({ status: 'active', pageSize: 100, sort: 'room' }).then((r) => r.data)])
      .then(([items, residents]) => { if (live) setLists({ items, residents, loaded: true }); })
      .catch(() => { if (live) setLists((l) => ({ ...l, loaded: true })); });
    return () => { live = false; };
  }, [version]);
  return { ...lists, reload: () => setVersion((v) => v + 1) };
}

export const itemChoices = (items) => items.filter((i) => i.active).map((i) => ({ id: i.id, text: i.label, sub: `${KIND[i.kind]} · ${i.categoryName}` }));
export const residentChoices = (residents) => residents.map((r) => ({ id: r.id, text: r.fullName, sub: [r.residentCode, r.bedCode && `giường ${r.bedCode}`].filter(Boolean).join(' · ') }));

const positive = (v) => v !== '' && Number.isFinite(Number(v)) && Number(v) > 0;

function validateReceive(f) {
  const e = {};
  if (!f.itemId) e.itemId = 'Chọn thuốc hoặc vật tư.';
  if (f.source === 'family' && !f.residentId) e.residentId = 'Thuốc gia đình mang vào phải thuộc về một người.';
  if (!positive(f.quantity)) e.quantity = 'Nhập số lượng lớn hơn 0.';
  if (f.unitPrice !== '' && !(Number(f.unitPrice) >= 0)) e.unitPrice = 'Giá không hợp lệ.';
  if (f.expiryDate && f.expiryDate < (f.receivedAt || todayIso())) e.expiryDate = 'Hàng đã hết hạn: kiểm tra lại ngày.';
  if (f.receivedAt && f.receivedAt > todayIso()) e.receivedAt = 'Ngày nhận không được sau hôm nay.';
  if (f.useWithinDays !== '' && !(Number.isInteger(Number(f.useWithinDays)) && Number(f.useWithinDays) >= 1)) e.useWithinDays = 'Số ngày từ 1 trở lên.';
  return e;
}

/**
 * "Nhận hàng": medicine or supplies coming in, from a family or bought by the center.
 * Office, nurses and the pharmacist all record what they receive; the note keeps any receipt details.
 */
export function ReceiveModal({ open, onClose, onSaved, lists, preset }) {
  const toast = useToast();
  const blank = { itemId: '', residentId: '', source: 'family', quantity: '', unitPrice: '', lotNumber: '', receivedAt: todayIso(), expiryDate: '', openedAt: '', useWithinDays: '', broughtBy: '', note: '' };
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF({ ...blank, ...(preset ? {
      itemId: preset.itemId ? String(preset.itemId) : '',
      residentId: preset.residentId ? String(preset.residentId) : '',
      source: preset.residentId ? 'family' : 'center',
    } : {}) });
    setErrors({}); setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset]);

  const item = lists.items.find((i) => String(i.id) === f.itemId);
  const set = (name) => (e) => setF((x) => ({ ...x, [name]: e.target.value }));
  const field = (name) => ({ name, value: f[name], onChange: set(name), error: errors[name] });
  const total = positive(f.quantity) && f.unitPrice !== '' ? Number(f.quantity) * Number(f.unitPrice) : null;

  async function submit(e) {
    e.preventDefault();
    const found = validateReceive(f);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setFormError('');
    try {
      await stockApi.receive({ ...f, itemId: Number(f.itemId), residentId: f.residentId ? Number(f.residentId) : null });
      toast('Đã ghi nhận hàng vào kho.');
      onSaved?.();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nhận thuốc / vật tư" className="modal-wide">
      <form noValidate onSubmit={submit}>
        <Alert>{formError}</Alert>
        <SearchPicker label="Thuốc / vật tư" required items={itemChoices(lists.items)} value={f.itemId} error={errors.itemId}
          onChange={(v) => setF((x) => ({ ...x, itemId: v }))} placeholder="Gõ tên thuốc hoặc vật tư…"
          hint="Không có trong danh sách? Dược sĩ thêm ở thẻ Danh mục." />
        <div className="grid-2">
          <FormField as="select" label="Nguồn" required options={options(SOURCE)} {...field('source')} />
          <SearchPicker label={f.source === 'family' ? 'Của người cao tuổi' : 'Dành riêng cho (nếu có)'} required={f.source === 'family'}
            items={residentChoices(lists.residents)} value={f.residentId} error={errors.residentId}
            onChange={(v) => setF((x) => ({ ...x, residentId: v }))} placeholder="Gõ tên hoặc mã…"
            hint={f.source === 'family' ? undefined : 'Bỏ trống nếu là hàng chung của trung tâm.'} />
          <FormField label={`Số lượng${item ? ` (${item.unit})` : ''}`} required type="number" min="0" step="any" inputMode="decimal" {...field('quantity')} />
          <FormField label={`Đơn giá (đ / ${item?.unit || 'đơn vị'})`} type="number" min="0" step="any" inputMode="numeric"
            hint={total != null ? `Thành tiền: ${total.toLocaleString('vi-VN')} đ` : 'Để tính tiền thuốc trung tâm cấp. Có thể bỏ trống.'} {...field('unitPrice')} />
          <FormField label="Ngày nhận" type="date" max={todayIso()} {...field('receivedAt')} />
          <FormField label="Hạn sử dụng" type="date" hint="Ghi theo vỏ hộp." {...field('expiryDate')} />
          <FormField label="Số lô" {...field('lotNumber')} />
          <FormField label={f.source === 'family' ? 'Người mang vào' : 'Nơi mua / người giao'} placeholder={f.source === 'family' ? 'Ví dụ: anh Minh (con trai)' : 'Ví dụ: Nhà thuốc Long Châu'} {...field('broughtBy')} />
          <FormField label="Ngày mở hộp/lọ (nếu đã mở)" type="date" max={todayIso()} {...field('openedAt')} />
          <FormField label="Dùng trong (ngày) sau khi mở" type="number" min="1" hint="Ví dụ siro, thuốc nhỏ mắt: 30." {...field('useWithinDays')} />
        </div>
        <FormField as="textarea" label="Ghi chú / hóa đơn" placeholder="Ví dụ: hóa đơn số 0012345, đã thanh toán; thuốc bác sĩ Dung kê ngày 20/12." {...field('note')} />
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Ghi nhận'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** "Xuất vật tư": supplies (or a medicine outside the dose list) given out, for one resident or for general use. */
export function IssueModal({ open, onClose, onSaved, lists, preset }) {
  const toast = useToast();
  const blank = { itemId: '', residentId: '', quantity: '', note: '' };
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setF({ ...blank, ...(preset ? { itemId: String(preset.itemId), residentId: preset.residentId ? String(preset.residentId) : '' } : {}) }); setErrors({}); setFormError(''); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset]);
  const item = lists.items.find((i) => String(i.id) === f.itemId);
  const field = (name) => ({ name, value: f[name], error: errors[name], onChange: (e) => setF((x) => ({ ...x, [name]: e.target.value })) });

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (!f.itemId) found.itemId = 'Chọn thuốc hoặc vật tư.';
    if (!positive(f.quantity)) found.quantity = 'Nhập số lượng lớn hơn 0.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setFormError('');
    try {
      await stockApi.issue({ itemId: Number(f.itemId), residentId: f.residentId ? Number(f.residentId) : null, quantity: f.quantity, note: f.note });
      toast('Đã ghi xuất kho.');
      onSaved?.();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, { VALIDATION_ERROR: `Kho không đủ: ${err.details?.[0]?.message?.replace('Only', 'chỉ còn').replace('left.', '').trim() ?? 'kiểm tra số lượng'}.` }));
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Xuất vật tư / thuốc ngoài lịch">
      <form noValidate onSubmit={submit}>
        <Alert>{formError}</Alert>
        <p className="muted small">Thuốc trong lịch cho uống tự trừ kho khi ghi “Đã cho uống”. Dùng mẫu này cho bỉm, găng tay, băng gạc, hoặc thuốc dùng khi cần.</p>
        <SearchPicker label="Thuốc / vật tư" required items={itemChoices(lists.items)} value={f.itemId} error={errors.itemId} onChange={(v) => setF((x) => ({ ...x, itemId: v }))} />
        <SearchPicker label="Cho người cao tuổi" items={residentChoices(lists.residents)} value={f.residentId} onChange={(v) => setF((x) => ({ ...x, residentId: v }))}
          hint="Lấy hàng của người đó trước, hết thì lấy hàng chung (ghi là trung tâm cấp). Bỏ trống nếu dùng chung." />
        <FormField label={`Số lượng${item ? ` (${item.unit})` : ''}`} required type="number" min="0" step="any" {...field('quantity')} />
        <FormField as="textarea" label="Ghi chú" placeholder="Ví dụ: ca sáng, thay 2 lần." {...field('note')} />
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Ghi xuất kho'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** One action on a batch: open it, count it, throw some away, or give it back to the family. */
export function BatchAction({ batch, action, unit, onDone, onCancel }) {
  const toast = useToast();
  const [f, setF] = useState({ quantity: '', quantityLeft: String(batch.quantityLeft), reason: 'expired', note: '', openedAt: todayIso(), useWithinDays: batch.useWithinDays ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ name, value: f[name], onChange: (e) => setF((x) => ({ ...x, [name]: e.target.value })) });
  const title = useMemo(() => ({ open: 'Ghi ngày mở', count: 'Kiểm kê lô này', discard: 'Hủy bỏ', return: 'Trả lại gia đình' })[action], [action]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    let call;
    if (action === 'count') {
      if (f.quantityLeft === '' || !(Number(f.quantityLeft) >= 0)) { setError('Nhập số còn lại thực tế.'); return; }
      call = () => stockApi.count(batch.id, { quantityLeft: f.quantityLeft, note: f.note });
    } else if (action === 'open') {
      call = () => stockApi.open(batch.id, { openedAt: f.openedAt, useWithinDays: f.useWithinDays, note: f.note });
    } else {
      if (f.quantity !== '' && !(Number(f.quantity) > 0 && Number(f.quantity) <= batch.quantityLeft)) { setError(`Từ 0 đến ${fmtQty(batch.quantityLeft, unit)}.`); return; }
      const body = { quantity: f.quantity === '' ? undefined : f.quantity, note: f.note, reason: action === 'discard' ? f.reason : undefined };
      call = () => (action === 'discard' ? stockApi.discard(batch.id, body) : stockApi.returnToFamily(batch.id, body));
    }
    setBusy(true);
    try { await call(); toast('Đã lưu.'); onDone(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <form className="inline-form batch-action" noValidate onSubmit={submit}>
      <strong>{title}</strong>
      <Alert>{error}</Alert>
      <div className="grid-2">
        {action === 'count' && <FormField label={`Còn lại thực tế (${unit})`} type="number" min="0" step="any" required {...field('quantityLeft')} />}
        {action === 'open' && <>
          <FormField label="Ngày mở" type="date" max={todayIso()} {...field('openedAt')} />
          <FormField label="Dùng trong (ngày)" type="number" min="1" {...field('useWithinDays')} />
        </>}
        {(action === 'discard' || action === 'return') && (
          <FormField label={`Số lượng (${unit})`} type="number" min="0" step="any" hint={`Bỏ trống = cả ${fmtQty(batch.quantityLeft, unit)} còn lại.`} {...field('quantity')} />
        )}
        {action === 'discard' && <FormField as="select" label="Lý do" options={options(DISCARD_REASON)} {...field('reason')} />}
      </div>
      <FormField label="Ghi chú" {...field('note')} placeholder={action === 'count' ? 'Ví dụ: kiểm kê cuối tháng.' : ''} />
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Hủy</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
      </div>
    </form>
  );
}
