import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { stockApi } from '../../api/stock.js';
import { familyContactApi } from '../../api/family.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { can } from '../../utils/permissions.js';
import { errorMessage } from '../../utils/messages.js';
import { formatPhone } from '../../utils/formatPhone.js';
import { CALL_OUTCOME, formatDate, options } from '../../utils/labels.js';
import { REQUEST_STATUS, fmtDays, fmtQty, todayIso } from './stockLabels.js';

/**
 * "Cần bổ sung": what is running low. For a resident's medicine the family is told in the app;
 * if nobody has read it after the set hours, the nurse phones them and records the answer here.
 */
export function RestockTab({ version, onChanged, onReceive }) {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch(() => stockApi.restock(), [version]);
  const [mineOnly, setMineOnly] = useState(false);
  const [calling, setCalling] = useState(null);
  const [closing, setClosing] = useState(null);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const { requests, expiring, settings } = data;
  const shown = requests.filter((r) => !mineOnly || r.mine);
  const callDue = shown.filter((r) => r.callDue);
  const others = shown.filter((r) => !r.callDue);
  const anyMine = requests.some((r) => r.mine);

  return (
    <>
      <p className="muted small">
        Thuốc của một người được báo khi còn dưới {settings.restockDays} ngày. Gia đình nhận thông báo trong ứng dụng (không ghi tên thuốc qua email);
        sau {settings.restockCallHours} giờ chưa xem thì điều dưỡng gọi điện và ghi lại kết quả để dược sĩ biết.
      </p>
      {anyMine && (
        <label className="check"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Chỉ người tôi phụ trách</label>
      )}

      {shown.length === 0 ? <EmptyState title="Không có gì cần bổ sung." message="Khi thuốc hoặc vật tư xuống dưới mức, yêu cầu sẽ hiện ở đây." /> : (
        <>
          {callDue.length > 0 && <h2 className="h2 call-due-title">Cần gọi gia đình ({callDue.length})</h2>}
          <ul className="restock-list">
            {[...callDue, ...others].map((r) => (
              <li key={r.id} className={r.callDue ? 'restock-card call-due' : 'restock-card'}>
                <div className="restock-main">
                  <div>
                    <strong>{r.item}</strong>
                    {r.residentId ? (
                      <> · <Link to={`/residents/${r.residentId}?tab=family`}>{r.residentName}</Link> <span className="muted small">{r.residentCode}{r.bedCode && ` · giường ${r.bedCode}`}</span></>
                    ) : <> · <span className="center-tag">Hàng chung</span></>}
                  </div>
                  <div className="small">
                    {r.residentId
                      ? <>Còn <strong>{fmtQty(r.usable, r.unit)}</strong>, đủ khoảng <strong>{fmtDays(r.daysLeft)}</strong></>
                      : <>Còn <strong>{fmtQty(r.usable, r.unit)}</strong>, mức tối thiểu {fmtQty(r.minQuantity, r.unit)}</>}
                    {r.primaryNurseName && <span className="muted"> · Điều dưỡng phụ trách: {r.primaryNurseName}</span>}
                  </div>
                  {r.residentId && (
                    <div className="small restock-trail">
                      <span className="pill">{REQUEST_STATUS[r.status]}</span>
                      {r.familyNotified > 0
                        ? (r.familySeenAt ? <span>Gia đình đã xem lúc {formatDate(r.familySeenAt, true)}</span> : <span>Đã báo gia đình {r.hoursOpen < 1 ? 'vừa xong' : `${r.hoursOpen} giờ trước`}, chưa ai xem</span>)
                        : <span className="danger-text">Chưa có người thân nào có tài khoản để báo: cần gọi điện.</span>}
                      {r.calledAt && <span>· {r.calledByName} gọi {r.calledContact} lúc {formatDate(r.calledAt, true)}: {CALL_OUTCOME[r.callOutcome]}</span>}
                      {r.promisedDate && <span>· Hẹn mang vào {formatDate(r.promisedDate)}</span>}
                      {r.callNote && <span className="muted">· “{r.callNote}”</span>}
                    </div>
                  )}
                </div>
                <div className="row-actions">
                  {r.residentId && can(user, 'calls.log') && <button className={r.callDue ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => setCalling(r)}>{r.calledAt ? 'Gọi lại' : 'Gọi gia đình'}</button>}
                  {can(user, 'stock.receive') && <button className="btn btn-secondary" onClick={() => onReceive({ itemId: r.itemId, residentId: r.residentId })}>Đã nhận hàng</button>}
                  {can(user, 'stock.manage') && <button className="btn btn-link" onClick={() => setClosing(r)}>Đóng</button>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="h2">Sắp hết hạn hoặc đã hết hạn</h2>
      <p className="muted small">Lô còn hàng có hạn dùng trong {settings.expiryWarnDays} ngày tới. Hàng đã hết hạn không bao giờ được trừ cho liều thuốc.</p>
      {expiring.length === 0 ? <p className="muted">Không có lô nào.</p> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Thuốc / vật tư</th><th>Của</th><th className="num">Còn</th><th>Hạn dùng</th></tr></thead>
            <tbody>
              {expiring.map((b) => (
                <tr key={b.id} className={b.expired ? 'row-low' : undefined}>
                  <td>{b.item}{b.lotNumber && <div className="muted small">Lô {b.lotNumber}</div>}</td>
                  <td>{b.residentName ?? <span className="center-tag">Trung tâm</span>}</td>
                  <td className="num">{fmtQty(b.quantityLeft, b.unit)}</td>
                  <td><span className="pill pill-warn">{b.expired ? 'Đã hết hạn ' : ''}{formatDate(b.until)}{b.useBy && b.until === b.useBy && ' (đã mở)'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CallModal request={calling} onClose={() => setCalling(null)} onSaved={() => { setCalling(null); onChanged(); }} />
      <CloseModal request={closing} onClose={() => setClosing(null)} onSaved={() => { setClosing(null); onChanged(); }} />
    </>
  );
}

const OTHER = 'other';

/** The nurse's call to the family about a medicine running out, reported back to the pharmacist. */
function CallModal({ request, onClose, onSaved }) {
  const toast = useToast();
  const [contacts, setContacts] = useState(null);
  const [f, setF] = useState({});
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!request) return;
    setContacts(null); setErrors({}); setFormError('');
    familyContactApi.calls(request.residentId).then((d) => {
      setContacts(d.contacts);
      const first = d.contacts[0];
      setF({ relativeUserId: first ? String(first.userId) : OTHER, contactName: '', phone: first?.phone || '', outcome: '', promisedDate: '', note: '' });
    }).catch((err) => setFormError(errorMessage(err)));
  }, [request]);

  const field = (name) => ({ name, value: f[name] ?? '', error: errors[name], onChange: (e) => setF((x) => ({ ...x, [name]: e.target.value })) });

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (!f.outcome) found.outcome = 'Chọn kết quả cuộc gọi.';
    if (f.relativeUserId === OTHER && !f.contactName?.trim()) found.contactName = 'Nhập tên người được gọi.';
    if (f.relativeUserId === OTHER && !f.phone?.trim()) found.phone = 'Nhập số đã gọi.';
    if (f.promisedDate && f.promisedDate < todayIso()) found.promisedDate = 'Ngày hẹn không được trước hôm nay.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setFormError('');
    const linked = f.relativeUserId !== OTHER;
    try {
      await stockApi.logCall(request.id, {
        relativeUserId: linked ? Number(f.relativeUserId) : null, contactName: linked ? undefined : f.contactName,
        phone: f.phone || undefined, outcome: f.outcome, promisedDate: f.promisedDate, note: f.note,
      });
      toast('Đã ghi cuộc gọi. Dược sĩ sẽ thấy kết quả.');
      onSaved();
    } catch (err) { setFormError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Modal open={Boolean(request)} onClose={onClose} title="Gọi gia đình về thuốc sắp hết">
      {request && (
        <form noValidate onSubmit={submit}>
          <p className="small"><strong>{request.residentName}</strong>: {request.item}, còn đủ khoảng {fmtDays(request.daysLeft)}.</p>
          <Alert>{formError}</Alert>
          {!contacts ? <Loading /> : (
            <>
              {contacts.length > 0 && (
                <ul className="call-contacts">
                  {contacts.map((c) => (
                    <li key={c.userId}><strong>{c.fullName}</strong> ({c.relationship}) · <a href={`tel:${c.phone}`}>{formatPhone(c.phone)}</a>{c.isEmergencyContact && <span className="pill">Liên hệ khẩn</span>}</li>
                  ))}
                </ul>
              )}
              <div className="grid-2">
                <FormField as="select" label="Người được gọi" options={[...contacts.map((c) => ({ value: String(c.userId), label: `${c.fullName} (${c.relationship})` })), { value: OTHER, label: 'Người khác / số khác' }]}
                  {...field('relativeUserId')} onChange={(e) => { const c = contacts.find((x) => String(x.userId) === e.target.value); setF((x) => ({ ...x, relativeUserId: e.target.value, phone: c?.phone || '' })); }} />
                {f.relativeUserId === OTHER && <FormField label="Tên người được gọi" required {...field('contactName')} />}
                <FormField label="Số đã gọi" type="tel" required={f.relativeUserId === OTHER} {...field('phone')} />
                <FormField label="Gia đình hẹn mang vào ngày" type="date" min={todayIso()} {...field('promisedDate')} />
              </div>
              <fieldset className="outcome-choices">
                <legend>Kết quả <span className="required" aria-hidden="true">*</span></legend>
                {options(CALL_OUTCOME).map((o) => (
                  <label key={o.value} className={f.outcome === o.value ? 'choice selected' : 'choice'}>
                    <input type="radio" name="outcome" value={o.value} checked={f.outcome === o.value} onChange={field('outcome').onChange} />
                    {o.label}
                  </label>
                ))}
                {errors.outcome && <small className="field-error">{errors.outcome}</small>}
              </fieldset>
              <FormField as="textarea" label="Ghi chú cho dược sĩ" placeholder="Ví dụ: anh Minh sẽ mang 2 hộp vào thứ Tư; nhờ trung tâm mua tạm 3 ngày." {...field('note')} />
              <div className="actions">
                <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
                <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu cuộc gọi'}</button>
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}

/** Close a request by hand: done another way, or no longer needed (medicine stopped). */
function CloseModal({ request, onClose, onSaved }) {
  const toast = useToast();
  const [status, setStatus] = useState('closed');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setStatus('closed'); setNote(''); setError(''); }, [request]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await stockApi.close(request.id, { status, note }); toast('Đã đóng yêu cầu.'); onSaved(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Modal open={Boolean(request)} onClose={onClose} title="Đóng yêu cầu bổ sung">
      {request && (
        <form noValidate onSubmit={submit}>
          <p className="small">{request.item}{request.residentName && ` · ${request.residentName}`}</p>
          <Alert>{error}</Alert>
          <p className="muted small">Yêu cầu tự đóng khi nhận đủ hàng. Chỉ đóng tay khi đã giải quyết cách khác. Sau khi đóng, hệ thống không báo lại cho đến khi nhận thêm hàng{request.residentId ? ' hoặc thuốc chỉ còn dưới 1 ngày' : ''}.</p>
          <FormField as="select" label="Cách đóng" options={[{ value: 'closed', label: 'Đã giải quyết' }, { value: 'cancelled', label: 'Không cần nữa (ví dụ bác sĩ đổi thuốc)' }]} value={status} onChange={(e) => setStatus(e.target.value)} />
          <FormField as="textarea" label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Đóng yêu cầu'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
