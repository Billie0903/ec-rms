import { useEffect, useState } from 'react';
import { careApi } from '../../api/care.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useInlineForm } from '../../hooks/useInlineForm.js';
import { useToast } from '../../hooks/useToast.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { ROUTE, formatDate, options } from '../../utils/labels.js';
import { validateMedication } from '../../validation/care.js';
import { errorMessage } from '../../utils/messages.js';
import { dosesApi } from '../../api/doses.js';
import DoseList from '../doses/DoseList.jsx';
import { stockApi } from '../../api/stock.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { can } from '../../utils/permissions.js';
import { SearchPicker } from '../stock/SearchPicker.jsx';

const TODAY = new Date().toISOString().slice(0, 10);
const BLANK = { name: '', dosage: '', route: 'oral', timesOfDay: ['08:00'], instructions: '', startDate: TODAY, endDate: '', prescribedBy: '', itemId: '', doseQty: '' };

export default function MedicationsTab({ residentId, readOnly, showDoses, canRecordDoses }) {
  const toast = useToast();
  const [showStopped, setShowStopped] = useState(false);
  const { data, loading, error, reload } = useFetch(() => careApi.listMedications(residentId, showStopped), [residentId, showStopped]);
  const { user } = useAuth();
  const linkStock = can(user, 'stock.read');
  const f = useInlineForm(BLANK, (form) => {
    const e = validateMedication(form);
    if (form.itemId && !(Number(form.doseQty) > 0)) e.doseQty = 'Nhập lượng mỗi liều, ví dụ 1 hoặc 0.5.';
    return e;
  });
  const [stockItems, setStockItems] = useState(null);
  useEffect(() => {
    if (linkStock && f.editing !== null && !stockItems) stockApi.items().then((rows) => setStockItems(rows.filter((i) => i.kind === 'medicine'))).catch(() => setStockItems([]));
  }, [linkStock, f.editing, stockItems]);
  const toBody = ({ itemId, doseQty, ...rest }) => (linkStock ? { ...rest, itemId: itemId ? Number(itemId) : null, doseQty: itemId ? Number(doseQty) : null } : rest);
  const toForm = (x) => ({ ...x, instructions: x.instructions ?? '', endDate: x.endDate ?? '', prescribedBy: x.prescribedBy ?? '', itemId: x.itemId ? String(x.itemId) : '', doseQty: x.doseQty ?? '' });
  const chosenItem = stockItems?.find((i) => String(i.id) === f.form.itemId);

  const setTime = (i, v) => f.setForm((x) => ({ ...x, timesOfDay: x.timesOfDay.map((t, j) => (j === i ? v : t)) }));

  async function stop(med) {
    if (!window.confirm(`Ngưng thuốc ${med.name}?`)) return;
    try { await careApi.stopMedication(med.id); toast('Đã ngưng thuốc.'); reload(); } catch (err) { toast(errorMessage(err), 'error'); }
  }

  return (
    <>
    {showDoses && <TodayDoses residentId={residentId} canRecord={canRecordDoses} medsVersion={data} />}
    <div className="card">
      <div className="section-header">
        <h2>Thuốc đang dùng</h2>
        <div className="header-actions">
          <label className="checkbox small"><input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} /> Hiện thuốc đã ngưng</label>
          {!readOnly && f.editing === null && <button className="btn btn-secondary" onClick={() => f.open(null)}>+ Thêm thuốc</button>}
        </div>
      </div>

      {f.editing !== null && (
        <form className="inline-form" noValidate onSubmit={async (e) => {
          const ok = await f.submit(e, (form, id) => (id === 'new' ? careApi.createMedication(residentId, toBody(form)) : careApi.updateMedication(id, toBody(form))));
          if (ok) { toast('Đã lưu thuốc.'); reload(); }
        }}>
          <Alert>{f.formError}</Alert>
          <div className="grid-2">
            <FormField label="Tên thuốc" required {...f.field('name')} />
            <FormField label="Liều dùng" required placeholder="VD: 5 mg" {...f.field('dosage')} />
            <FormField as="select" label="Đường dùng" options={options(ROUTE)} {...f.field('route')} />
            <FormField label="Bác sĩ kê đơn" {...f.field('prescribedBy')} />
            <FormField type="date" label="Ngày bắt đầu" required {...f.field('startDate')} />
            <FormField type="date" label="Ngày kết thúc" {...f.field('endDate')} />
          </div>
          <div className="field">
            <label>Giờ dùng <span className="required">*</span></label>
            <div className="time-list">
              {f.form.timesOfDay.map((t, i) => (
                <span key={i} className="time-item">
                  <input type="time" className="input" aria-label={`Giờ ${i + 1}`} value={t} onChange={(e) => setTime(i, e.target.value)} />
                  {f.form.timesOfDay.length > 1 && (
                    <button type="button" className="btn btn-link danger" aria-label="Xóa giờ"
                      onClick={() => f.setForm((x) => ({ ...x, timesOfDay: x.timesOfDay.filter((_, j) => j !== i) }))}>✕</button>
                  )}
                </span>
              ))}
              <button type="button" className="btn btn-link" onClick={() => f.setForm((x) => ({ ...x, timesOfDay: [...x.timesOfDay, '20:00'] }))}>+ thêm giờ</button>
            </div>
            {f.errors.timesOfDay && <small className="field-error">{f.errors.timesOfDay}</small>}
          </div>
          <FormField as="textarea" label="Hướng dẫn" placeholder="VD: Uống sau ăn" {...f.field('instructions')} />
          {linkStock && (
            <div className="grid-2 stock-link">
              <SearchPicker label="Lấy từ kho (mặt hàng)" items={(stockItems ?? []).map((i) => ({ id: i.id, text: i.label, sub: i.categoryName }))}
                value={f.form.itemId} onChange={(v) => f.setForm((x) => ({ ...x, itemId: v }))} placeholder="Gõ tên thuốc trong kho…"
                hint="Khi ghi “Đã cho uống”, kho tự trừ và báo khi còn ít. Bỏ trống nếu không theo dõi." />
              {f.form.itemId && <FormField label={`Mỗi liều dùng${chosenItem ? ` (${chosenItem.unit})` : ''}`} type="number" min="0" step="any" required hint="Ví dụ 1 viên, 0.5 viên, 5 ml." {...f.field('doseQty')} />}
            </div>
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={f.close}>Hủy</button>
            <button className="btn btn-primary" disabled={f.busy}>{f.busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      )}

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState title="Chưa có thuốc nào" />
      ) : (
        <ul className="record-list">
          {data.map((m) => (
            <li key={m.id} className={m.active ? undefined : 'inactive'}>
              <div>
                <strong>{m.name}</strong> · {m.dosage} <span className="muted">({ROUTE[m.route]})</span>
                {!m.active && <span className="pill pill-gray"> Đã ngưng</span>}
                <div className="time-pills">{m.timesOfDay.map((t) => <span key={t} className="pill pill-green">{t}</span>)}</div>
                {m.instructions && <div className="small">{m.instructions}</div>}
                {linkStock && m.itemId && <div className="muted small">Kho: {m.itemLabel} · {m.doseQty} {m.itemUnit}/liều</div>}
                <div className="muted small">
                  Từ {formatDate(m.startDate)}{m.endDate && ` đến ${formatDate(m.endDate)}`}{m.prescribedBy && ` · ${m.prescribedBy}`}
                </div>
              </div>
              {!readOnly && m.active && (
                <div className="row-actions">
                  <button className="btn btn-link" onClick={() => f.open(m, toForm)}>Sửa</button>
                  <button className="btn btn-link danger" onClick={() => stop(m)}>Ngưng</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
    </>
  );
}

/** Today's doses for this resident, recorded the same way as on "Thuốc hôm nay". */
function TodayDoses({ residentId, canRecord, medsVersion }) {
  const { data, loading, error, reload } = useFetch(() => dosesApi.forResident(residentId), [residentId, medsVersion]);
  if (loading && !data) return <div className="card"><Loading /></div>;
  if (error) return <div className="card"><ErrorState message={errorMessage(error)} onRetry={reload} /></div>;
  if (!data.doses.length) return null;
  const s = data.summary;
  return (
    <div className="card">
      <div className="section-header">
        <h2>Liều hôm nay</h2>
        <span className="muted small">{s.given + s.refused + s.missed}/{s.total} liều đã ghi</span>
      </div>
      <DoseList day={data} canRecord={canRecord} showResident={false} onChange={reload} />
    </div>
  );
}
