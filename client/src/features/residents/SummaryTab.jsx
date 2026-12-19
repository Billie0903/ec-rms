import { useState } from 'react';
import { summariesApi } from '../../api/summaries.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { formatDate } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { can } from '../../utils/permissions.js';
import { mondayOf, validateSummary } from '../../validation/summary.js';

/** Staff "Tóm tắt" tab: the weekly summaries families read. */
export default function SummaryTab({ residentId, readOnly }) {
  const { user } = useAuth();
  return (
    <div className="family-contact">
      <WeeklySummaries residentId={residentId} canWrite={!readOnly && can(user, 'summaries.write')} />
    </div>
  );
}

const blank = () => ({ weekStart: mondayOf(), content: '' });

function WeeklySummaries({ residentId, canWrite }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => summariesApi.list(residentId), [residentId]);
  const [form, setForm] = useState(null); // null | { id?, weekStart, content }
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(''); // '' | 'save' | 'publish'

  async function save(publish) {
    const found = validateSummary(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(publish ? 'publish' : 'save'); setFormError('');
    try {
      if (form.id) await summariesApi.update(form.id, { content: form.content, ...(publish && { publish: true }) });
      else await summariesApi.create(residentId, { weekStart: form.weekStart, content: form.content, publish });
      toast(publish ? 'Đã gửi tóm tắt cho gia đình.' : 'Đã lưu bản nháp.');
      setForm(null); reload();
    } catch (err) {
      if (err.code === 'VALIDATION_ERROR') setErrors(err.fieldErrors);
      setFormError(errorMessage(err, { CONFLICT: 'Tuần này đã có bản tóm tắt. Hãy sửa bản đó.' }));
    } finally { setBusy(''); }
  }

  async function publish(s) {
    try { await summariesApi.update(s.id, { publish: true }); toast('Đã gửi tóm tắt cho gia đình.'); reload(); } catch (err) { toast(errorMessage(err), 'error'); }
  }

  return (
    <div className="card">
      <div className="section-header">
        <h2>Tóm tắt tuần gửi gia đình</h2>
        {canWrite && !form && <button className="btn btn-secondary" onClick={() => { setForm(blank()); setErrors({}); setFormError(''); }}>+ Viết tóm tắt tuần</button>}
      </div>
      <p className="muted small">Gia đình chỉ thấy bản đã gửi. Khi gửi, người thân nhận thông báo trên chuông.</p>

      {form && (
        <div className="inline-form">
          <Alert>{formError}</Alert>
          <div className="grid-2">
            <FormField type="date" label="Tuần bắt đầu (thứ Hai)" required disabled={Boolean(form.id)} value={form.weekStart} error={errors.weekStart}
              onChange={(e) => setForm({ ...form, weekStart: e.target.value })} />
          </div>
          <FormField as="textarea" label="Nội dung" required rows={6} value={form.content} error={errors.content}
            hint="Viết về sinh hoạt, ăn uống, tinh thần và lịch sắp tới. Không ghi tên thuốc hay chỉ số cụ thể."
            onChange={(e) => setForm({ ...form, content: e.target.value })} />
          <div className="actions draft-actions">
            <span className="spacer" />
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)} disabled={Boolean(busy)}>Hủy</button>
            <button type="button" className="btn btn-secondary" onClick={() => save(false)} disabled={Boolean(busy)}>{busy === 'save' ? 'Đang lưu…' : 'Lưu nháp'}</button>
            <button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={Boolean(busy)}>{busy === 'publish' ? 'Đang gửi…' : 'Lưu và gửi gia đình'}</button>
          </div>
        </div>
      )}

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState title="Chưa có tóm tắt tuần nào" message={canWrite ? 'Bấm “Viết tóm tắt tuần” để bắt đầu.' : undefined} />
      ) : (
        <ul className="summary-list">
          {data.map((s) => (
            <li key={s.id} className="summary-item">
              <div className="timeline-meta">
                <strong>Tuần từ {formatDate(s.week_start)}</strong>
                {s.published_at ? <span className="pill pill-green">Đã gửi {formatDate(s.published_at)}</span> : <span className="pill pill-amber">Bản nháp</span>}
                {s.source === 'ai' && <span className="pill pill-gray">Nháp từ AI</span>}
              </div>
              <p>{s.content}</p>
              {canWrite && !s.published_at && (
                <div className="row-actions">
                  <button className="btn btn-link" onClick={() => { setForm({ id: s.id, weekStart: s.week_start, content: s.content }); setErrors({}); setFormError(''); }}>Sửa</button>
                  <button className="btn btn-link" onClick={() => publish(s)}>Gửi gia đình</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
