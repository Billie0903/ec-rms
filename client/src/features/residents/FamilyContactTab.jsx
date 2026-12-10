import { useState } from 'react';
import { familyContactApi } from '../../api/family.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useInlineForm } from '../../hooks/useInlineForm.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Badge } from '../../components/Badge.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { CALL_OUTCOME, CALL_REASON, NOTIFICATION_KIND, formatDate, options } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { can } from '../../utils/permissions.js';
import { validateCall, validateNotification } from '../../validation/family.js';
import { zaloText } from './zaloText.js';
import './family-contact.css';

const OTHER = 'other';
const PROMPTS = {
  hospital: {
    text: 'Đã gọi cho người nhà chưa? Hãy gọi người liên hệ khẩn cấp trước, rồi ghi lại kết quả. Gia đình cũng đã nhận thông báo “vui lòng gọi trung tâm” (không kèm chi tiết).',
    reason: 'hospital',
  },
  deceased: {
    text: 'Hãy báo tin trực tiếp cho gia đình qua điện thoại hoặc gặp mặt, rồi ghi lại cuộc gọi. Ứng dụng không tự gửi thông báo nào trong trường hợp này.',
    reason: 'death',
  },
};

/** Staff tab: phone the family (emergency contacts first), log the call, and send notifications. */
export default function FamilyContactTab({ residentId, readOnly, prompt }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => familyContactApi.calls(residentId), [residentId]);
  const canLog = !readOnly && can(user, 'calls.log');
  const p = PROMPTS[prompt];

  const call = useInlineForm({}, validateCall);
  function startCall(contact) {
    call.open(null);
    call.setForm({
      relativeUserId: contact ? String(contact.userId) : OTHER,
      contactName: '', phone: contact?.phone || '', reason: p?.reason || '', outcome: '', note: '',
    });
  }

  if (loading && !data) return <div className="card"><Loading /></div>;
  if (error) return <div className="card"><ErrorState message={errorMessage(error)} onRetry={reload} /></div>;

  return (
    <div className="family-contact">
      {p && canLog && <Alert type="info">{p.text}</Alert>}

      <div className="card">
        <div className="section-header">
          <h2>Gọi cho gia đình</h2>
          {canLog && call.editing === null && <button className="btn btn-secondary" onClick={() => startCall(null)}>+ Ghi cuộc gọi số khác</button>}
        </div>
        {data.contacts.length === 0 ? (
          <EmptyState title="Chưa có người thân nào được liên kết" message="Xem số điện thoại trong hợp đồng, rồi dùng “Ghi cuộc gọi số khác”." />
        ) : (
          <ul className="contact-list">
            {data.contacts.map((c) => (
              <li key={c.userId} className="contact-card">
                <div>
                  <strong>{c.fullName}</strong> <span className="muted">· {c.relationship}</span>
                  <div className="contact-tags">
                    {c.isEmergencyContact && <span className="pill pill-red">Liên hệ khẩn cấp</span>}
                    {c.isLegalGuardian && <span className="pill pill-gray">Người giám hộ</span>}
                  </div>
                </div>
                <div className="contact-actions">
                  {c.phone ? <a className="btn btn-secondary phone-link" href={`tel:${c.phone}`}>📞 {c.phone}</a> : <span className="muted small">Chưa có số điện thoại</span>}
                  {canLog && <button className="btn btn-primary" onClick={() => startCall(c)}>Ghi cuộc gọi</button>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {call.editing !== null && (
          <CallForm f={call} contacts={data.contacts} onSubmit={async (e) => {
            const ok = await call.submit(e, (form) => familyContactApi.logCall(residentId, toCallBody(form)));
            if (ok) { toast('Đã ghi cuộc gọi.'); reload(); }
          }} />
        )}

        <h3 className="subheading">Lịch sử cuộc gọi</h3>
        {data.calls.length === 0 ? <p className="muted">Chưa ghi cuộc gọi nào.</p> : (
          <ul className="timeline">
            {data.calls.map((c) => (
              <li key={c.id}>
                <div className="timeline-meta">
                  <Badge value={c.outcome} label={CALL_OUTCOME[c.outcome]} />
                  <span className="pill pill-gray">{CALL_REASON[c.reason]}</span>
                  <span className="muted small">{formatDate(c.calledAt, true)} · {c.calledByName || '—'}</span>
                </div>
                <p>{c.contactName} · {c.phone}{c.note && <> — {c.note}</>}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <SentNotifications residentId={residentId} canSend={!readOnly && can(user, 'family.notify')} />
    </div>
  );
}

function toCallBody(f) {
  const linked = f.relativeUserId && f.relativeUserId !== OTHER;
  return {
    relativeUserId: linked ? Number(f.relativeUserId) : null,
    contactName: linked ? undefined : f.contactName,
    phone: f.phone || undefined,
    reason: f.reason, outcome: f.outcome, note: f.note,
  };
}

function CallForm({ f, contacts, onSubmit }) {
  const who = f.form.relativeUserId;
  const pick = f.field('relativeUserId');
  return (
    <form className="inline-form call-form" noValidate onSubmit={onSubmit}>
      <h3>Ghi cuộc gọi</h3>
      <Alert>{f.formError}</Alert>
      <div className="grid-2">
        <FormField as="select" label="Người được gọi" options={[...contacts.map((c) => ({ value: String(c.userId), label: `${c.fullName} (${c.relationship})` })), { value: OTHER, label: 'Người khác / số khác' }]}
          {...pick} onChange={(e) => {
            const c = contacts.find((x) => String(x.userId) === e.target.value);
            f.setForm((x) => ({ ...x, relativeUserId: e.target.value, phone: c?.phone || '' }));
          }} />
        {who === OTHER && <FormField label="Tên người được gọi" required {...f.field('contactName')} />}
        <FormField label="Số đã gọi" type="tel" required={who === OTHER} hint="Sửa nếu bạn gọi số khác." {...f.field('phone')} />
        <FormField as="select" label="Lý do" required placeholder="Chọn…" options={options(CALL_REASON)} {...f.field('reason')} />
      </div>
      <fieldset className="outcome-choices">
        <legend>Kết quả <span className="required" aria-hidden="true">*</span></legend>
        {options(CALL_OUTCOME).map((o) => (
          <label key={o.value} className={f.form.outcome === o.value ? 'choice selected' : 'choice'}>
            <input type="radio" name="outcome" value={o.value} checked={f.form.outcome === o.value} onChange={f.field('outcome').onChange} />
            {o.label}
          </label>
        ))}
        {f.errors.outcome && <small className="field-error">{f.errors.outcome}</small>}
      </fieldset>
      <FormField as="textarea" label="Ghi chú" hint="Ví dụ: gia đình sẽ vào viện lúc 9 giờ. Không nghe máy thì gọi người tiếp theo trong danh sách." {...f.field('note')} />
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={f.close}>Hủy</button>
        <button className="btn btn-primary" disabled={f.busy}>{f.busy ? 'Đang lưu…' : 'Lưu cuộc gọi'}</button>
      </div>
    </form>
  );
}

const BLANK_NOTICE = { kind: 'update', title: '', body: '', audience: 'all' };

function SentNotifications({ residentId, canSend }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => familyContactApi.sent(residentId), [residentId]);
  const f = useInlineForm(BLANK_NOTICE, validateNotification);
  const [copiedId, setCopiedId] = useState(null);

  async function copy(n) {
    try { await navigator.clipboard.writeText(zaloText(n, window.location.origin)); setCopiedId(n.id); setTimeout(() => setCopiedId(null), 2000); } catch { toast('Trình duyệt chặn sao chép.', 'error'); }
  }

  return (
    <div className="card">
      <div className="section-header">
        <h2>Thông báo cho gia đình</h2>
        {canSend && f.editing === null && <button className="btn btn-secondary" onClick={() => f.open(null)}>+ Gửi thông báo</button>}
      </div>
      <p className="muted small">Gia đình thấy thông báo trong ứng dụng (biểu tượng chuông). Email và tin Zalo chỉ báo “có thông báo mới”, không kèm nội dung.</p>

      {f.editing !== null && (
        <form className="inline-form" noValidate onSubmit={async (e) => {
          let result;
          const ok = await f.submit(e, async (form) => { result = await familyContactApi.send(residentId, form); });
          if (ok) {
            toast(result.recipients ? `Đã gửi tới ${result.recipients} người thân${result.emailed ? `, ${result.emailed} email` : ''}.` : 'Đã lưu, nhưng chưa có người thân nào nhận được thông báo này.');
            reload();
          }
        }}>
          <Alert>{f.formError}</Alert>
          <Alert type="info">Không ghi chẩn đoán, tên thuốc hay chỉ số sức khỏe. Việc khẩn cấp: hãy gọi điện trước.</Alert>
          <div className="grid-2">
            <FormField as="select" label="Loại" options={[{ value: 'update', label: 'Thông báo thường' }, { value: 'urgent', label: 'Khẩn: mời gia đình gọi trung tâm' }]} {...f.field('kind')} />
            {f.form.kind === 'update'
              ? <FormField as="select" label="Gửi tới" options={[{ value: 'all', label: 'Tất cả người thân' }, { value: 'full', label: 'Chỉ người thân xem đầy đủ' }]} {...f.field('audience')} />
              : <p className="muted small field-note">Gửi tới người liên hệ khẩn cấp và người thân xem đầy đủ, kèm email.</p>}
          </div>
          <FormField label="Tiêu đề" required placeholder="Ví dụ: Lịch thăm dịp Tết" {...f.field('title')} />
          <FormField as="textarea" label="Nội dung (chỉ hiện trong ứng dụng)" rows={4} {...f.field('body')} />
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={f.close}>Hủy</button>
            <button className="btn btn-primary" disabled={f.busy}>{f.busy ? 'Đang gửi…' : 'Gửi'}</button>
          </div>
        </form>
      )}

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.length === 0 ? (
        <p className="muted">Chưa gửi thông báo nào.</p>
      ) : (
        <ul className="timeline">
          {data.map((n) => (
            <li key={n.id}>
              <div className="timeline-meta">
                <Badge value={n.kind} label={NOTIFICATION_KIND[n.kind]} />
                <span className="muted small">{formatDate(n.createdAt, true)} · {n.createdByName || 'Tự động'}</span>
              </div>
              <p><strong>{n.title}</strong>{n.body && <><br />{n.body}</>}</p>
              <div className="row-actions">
                <span className="muted small">Đã đọc {n.readCount}/{n.recipients}{n.emailedCount > 0 && ` · ${n.emailedCount} email`}</span>
                <button className="btn btn-link" onClick={() => copy(n)}>{copiedId === n.id ? 'Đã sao chép ✓' : 'Sao chép gửi Zalo'}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
