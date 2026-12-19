import { useEffect, useState } from 'react';
import { photosApi } from '../../api/photos.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { formatDate } from '../../utils/labels.js';
import { downloadUrl, expiryLabel } from '../../utils/photoExpiry.js';
import { errorMessage } from '../../utils/messages.js';
import { CAPTION_MAX, PHOTO_TYPES, checkPhotoFile, validateCaption } from '../../validation/photo.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const parseDate = (v) => new Date(String(v).replace(' ', 'T'));
/** True when the newest photo is more than a week old (or there is none). */
const isDue = (photos) => !photos[0] || Date.now() - parseDate(photos[0].createdAt).getTime() > WEEK_MS;
/** Days a photo is kept, from its dates (the server sends both). */
const keepDays = (p) => Math.round((parseDate(p.expiresAt) - parseDate(p.createdAt)) / (24 * 60 * 60 * 1000));

/**
 * Staff side of "photo updates": post a photo with a caption (about once a week),
 * edit the caption or delete. Families with photo consent see them as a timeline.
 */
export default function PhotosTab({ residentId, readOnly }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => photosApi.listUpdates(residentId), [residentId]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // photo id

  const canChange = (p) => !readOnly && (user.role === 'admin' || p.postedBy === user.id);
  const due = !readOnly && data && isDue(data);

  async function remove(p) {
    if (!window.confirm('Xóa ảnh này? Gia đình sẽ không còn thấy ảnh.')) return;
    try { await photosApi.deleteUpdate(p.id); toast('Đã xóa ảnh.'); reload(); } catch (err) { toast(errorMessage(err), 'error'); }
  }

  return (
    <div className="card">
      <div className="section-header">
        <h2>Ảnh gửi gia đình</h2>
        {!readOnly && !adding && <button className="btn btn-secondary" onClick={() => setAdding(true)}>+ Đăng ảnh</button>}
      </div>
      <p className="muted small">
        Chỉ người thân có quyền xem <strong>đầy đủ</strong> và đã <strong>đồng ý xem ảnh</strong> (tab Người thân) mới thấy các ảnh này. Nên đăng khoảng mỗi tuần một lần.
        {' '}Ảnh tự xóa sau {data?.[0] ? keepDays(data[0]) : 7} ngày để tiết kiệm dung lượng; gia đình có thể tải về trước đó.
      </p>
      {due && !adding && (
        <Alert type="info">{data[0] ? `Ảnh gần nhất đăng ngày ${formatDate(data[0].createdAt)}, đã hơn một tuần.` : 'Chưa có ảnh nào.'} Hãy đăng ảnh mới cho gia đình.</Alert>
      )}

      {adding && <NewPhotoForm residentId={residentId} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); toast('Đã đăng ảnh.'); reload(); }} />}

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState title="Chưa có ảnh nào" message="Ảnh sinh hoạt hằng tuần giúp gia đình yên tâm hơn." />
      ) : (
        <ul className="photo-grid">
          {data.map((p) => (
            <li key={p.id} className="photo-card">
              <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.caption || 'Ảnh sinh hoạt'} loading="lazy" /></a>
              <div className="photo-card-body">
                {editing === p.id ? (
                  <CaptionForm photo={p} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); toast('Đã lưu chú thích.'); reload(); }} />
                ) : (
                  <>
                    {p.caption ? <p>{p.caption}</p> : <p className="muted">Không có chú thích</p>}
                    <div className="muted small">{formatDate(p.createdAt, true)} · {p.postedByName || '—'} · {expiryLabel(p.expiresAt)}</div>
                    <div className="row-actions">
                      <a className="btn btn-link" href={downloadUrl(p.url)} download>Tải về</a>
                      {canChange(p) && <button className="btn btn-link" onClick={() => setEditing(p.id)}>Sửa chú thích</button>}
                      {canChange(p) && <button className="btn btn-link danger" onClick={() => remove(p)}>Xóa</button>}
                    </div>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewPhotoForm({ residentId, onCancel, onDone }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  // Show the chosen photo before upload; free the object URL when it changes or the form closes.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(e) {
    const f = e.target.files[0] ?? null;
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : '');
    setErrors((x) => ({ ...x, photo: f ? checkPhotoFile(f) : '' }));
  }

  async function submit(e) {
    e.preventDefault();
    const found = { photo: checkPhotoFile(file), caption: validateCaption(caption) };
    setErrors(found); setFormError('');
    if (found.photo || found.caption) return;
    setBusy(true);
    try {
      await photosApi.createUpdate(residentId, file, caption.trim());
      onDone();
    } catch (err) {
      if (err.code === 'VALIDATION_ERROR') setErrors(err.fieldErrors);
      setFormError(errorMessage(err));
    } finally { setBusy(false); }
  }

  return (
    <form className="inline-form" noValidate onSubmit={submit}>
      <Alert>{formError}</Alert>
      <div className="field">
        <label htmlFor="photo-file">Ảnh<span className="required" aria-hidden="true"> *</span></label>
        <input id="photo-file" type="file" accept={PHOTO_TYPES.join(',')} className={errors.photo ? 'input input-invalid' : 'input'} onChange={choose} />
        <small className="muted">JPG, PNG hoặc WebP, tối đa 10 MB. Ảnh được thu nhỏ và xóa thông tin vị trí khi tải lên.</small>
        {errors.photo && <small className="field-error">{errors.photo}</small>}
      </div>
      {preview && <img src={preview} alt="Ảnh xem trước" className="photo-preview" />}
      <FormField as="textarea" label="Chú thích" rows={3} maxLength={CAPTION_MAX} placeholder="VD: Cụ tham gia lớp làm hoa giấy sáng nay, rất vui."
        value={caption} error={errors.caption} hint={`${caption.length}/${CAPTION_MAX}`} onChange={(e) => setCaption(e.target.value)} />
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Hủy</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang tải lên…' : 'Đăng ảnh'}</button>
      </div>
    </form>
  );
}

function CaptionForm({ photo, onCancel, onDone }) {
  const [caption, setCaption] = useState(photo.caption ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const problem = validateCaption(caption);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try { await photosApi.updateCaption(photo.id, caption.trim()); onDone(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <form noValidate onSubmit={submit}>
      <FormField as="textarea" label="Chú thích" rows={3} maxLength={CAPTION_MAX} value={caption} error={error}
        hint={`${caption.length}/${CAPTION_MAX}`} onChange={(e) => setCaption(e.target.value)} />
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Hủy</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
      </div>
    </form>
  );
}
