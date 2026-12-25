import { formatPhone } from '../../utils/formatPhone.js';
import { useState } from 'react';
import { adminApi } from '../../api/admin.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Badge } from '../../components/Badge.jsx';
import { CopyLink } from '../../components/CopyLink.jsx';
import { FormField } from '../../components/FormField.jsx';
import { ReasonDialog } from '../../components/ReasonDialog.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { AccountPhotoModal } from '../../components/AccountPhotoModal.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { ACCOUNT_STATUS, formatDate, options } from '../../utils/labels.js';
import { OWNER_LABEL, ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import { validatePerson } from '../../validation/admin.js';
import { normalizePhone } from '../../validation/contact.js';
import { can } from '../../utils/permissions.js';

const STATUS_TONE = { invited: 'pending', active: 'approved', disabled: 'rejected' };

/** Role choices: Office (no users.manage) cannot create or make Admins. */
const roleOptions = (full) => options(ROLE_LABELS).filter((o) => full || o.value !== 'admin');

export default function UsersPage() {
  const { user: me } = useAuth();
  const full = can(me, 'users.manage'); // false for Office: no Admin accounts
  const toast = useToast();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const { data, loading, error, reload } = useFetch(() => adminApi.listUsers({ role, q: dq }), [role, dq]);
  const owner = Boolean(me.is_owner);
  const requests = useFetch(() => (owner ? adminApi.listDeleteRequests() : Promise.resolve([])), [owner]);
  const [askDelete, setAskDelete] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [photoFor, setPhotoFor] = useState(null);
  const [inviteResult, setInviteResult] = useState(null);
  const [resetResult, setResetResult] = useState(null);

  async function resend(u) {
    try { setInviteResult({ ...(await adminApi.resendInvite(u.id)), name: u.full_name, hasEmail: Boolean(u.email) }); } catch (err) { toast(errorMessage(err), 'error'); }
  }

  /** Owner only, for accounts never activated (wrong email, a test). Used accounts are locked instead. */
  async function remove(u) {
    const links = u.linkedResidents > 0 ? ` Liên kết với ${u.linkedResidents} người cao tuổi cũng bị gỡ.` : '';
    const used = u.status === 'invited' ? '' : ' Người này không đăng nhập được nữa; email, số điện thoại và ảnh bị gỡ, tên vẫn giữ trong các ghi chép cũ.';
    const nurse = u.status !== 'invited' && ['nurse', 'head_nurse'].includes(u.role) ? ' Người cao tuổi do người này phụ trách sẽ chưa có điều dưỡng chính.' : '';
    if (!window.confirm(`Xóa tài khoản ${u.full_name}${u.email ? ` (${u.email})` : ''}?${links}${used}${nurse} Không thể hoàn tác.`)) return;
    try {
      await adminApi.deleteUser(u.id);
      toast('Đã xóa tài khoản.');
    } catch (err) {
      toast(errorMessage(err, { CONFLICT: 'Tài khoản này vừa được kích hoạt nên không xóa được. Hãy khóa tài khoản.' }), 'error');
    }
    refresh();
  }

  function refresh() {
    reload();
    requests.reload();
    window.dispatchEvent(new Event('delete-requests-changed')); // the number in the menu
  }

  /** The Owner keeps the account, or the person who asked changes their mind. */
  async function clearRequest(u) {
    try { await adminApi.clearDeleteRequest(u.id); toast(owner ? 'Đã từ chối yêu cầu. Tài khoản được giữ lại.' : 'Đã rút yêu cầu.'); } catch (err) { toast(errorMessage(err), 'error'); }
    refresh();
  }

  /** For someone who forgot their password and has no email: the link goes out by Zalo. */
  async function resetLink(u) {
    if (!window.confirm(`Tạo đường dẫn đặt lại mật khẩu cho ${u.full_name}? Chỉ gửi sau khi đã xác nhận đúng người (gọi lại số điện thoại của họ).`)) return;
    try { setResetResult({ ...(await adminApi.resetLink(u.id)), name: u.full_name }); } catch (err) { toast(errorMessage(err), 'error'); }
  }

  return (
    <section>
      <div className="page-header">
        <h1>Tài khoản</h1>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>+ Tạo tài khoản</button>
      </div>

      {owner && requests.error && <Alert>Không tải được các yêu cầu xóa tài khoản.</Alert>}
      {owner && requests.data?.length > 0 && (
        <div className="card delete-requests">
          <h2 className="h2">Yêu cầu xóa tài khoản ({requests.data.length})</h2>
          <ul className="record-list">
            {requests.data.map((r) => (
              <li key={r.id}>
                <div>
                  <strong>{r.full_name}</strong> <span className="muted">· {ROLE_LABELS[r.role]} · {[r.email, formatPhone(r.phone)].filter((x) => x && x !== '—').join(' · ')}</span>
                  <div>“{r.reason}”</div>
                  <div className="muted small">{r.requestedByName ?? 'Tài khoản đã xóa'}{r.requestedByRole && ` (${ROLE_LABELS[r.requestedByRole]})`} yêu cầu lúc {formatDate(r.requestedAt, true)}</div>
                </div>
                <div className="row-actions">
                  <button className="btn btn-secondary" onClick={() => clearRequest(r)}>Từ chối</button>
                  <button className="btn btn-danger" onClick={() => remove(r)}>Xóa tài khoản</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="toolbar card">
        <input className="input search" type="search" placeholder="Tìm theo tên, email, số điện thoại…" aria-label="Tìm kiếm" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" aria-label="Lọc theo vai trò" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Mọi vai trò</option>
          {roleOptions(full).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {full && data && data.filter((u) => u.role === 'admin' && u.status === 'active').length < 2 && (
        <Alert type="info">
          Chỉ có 1 quản trị viên đang hoạt động. Hãy kích hoạt tài khoản quản trị viên dự phòng để không bị gián đoạn khi bạn vắng mặt.
        </Alert>
      )}

      {loading && !data ? <Loading /> : error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState title="Không tìm thấy tài khoản" />
      ) : (
        <table className="table responsive-table">
          <thead><tr><th>Họ tên</th><th>Email</th><th>Điện thoại</th><th>Vai trò</th><th>Trạng thái</th><th>Đăng nhập gần nhất</th><th /></tr></thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id}>
                <td data-label="Họ tên"><span className="name-with-avatar"><Avatar name={u.full_name} src={u.photo_url} size="sm" /><span><strong>{u.full_name}</strong>{u.id === me.id && <span className="muted"> (bạn)</span>}</span></span>
                  {u.role === 'relative' && <div className="muted small">{u.linkedResidents} người được liên kết</div>}</td>
                <td data-label="Email">{u.email || '—'}</td>
                <td data-label="Điện thoại">{formatPhone(u.phone)}</td>
                <td data-label="Vai trò">{ROLE_LABELS[u.role]}
                  {u.is_owner ? <div><span className="badge badge-owner" title="Không thể xóa, hạ quyền hoặc khóa">🔒 {OWNER_LABEL}</span></div> : null}</td>
                <td data-label="Trạng thái"><Badge value={STATUS_TONE[u.status]} label={ACCOUNT_STATUS[u.status]} />
                  {Boolean(u.deleteRequested) && <div className="muted small">Đang chờ xóa</div>}</td>
                <td data-label="Đăng nhập gần nhất">{formatDate(u.last_login_at, true)}</td>
                <td data-label="">
                  <div className="row-actions">
                    {(!u.is_owner || u.id === me.id) && <button className="btn btn-link" onClick={() => setEditing(u)}>Sửa</button>}
                    {full && (!u.is_owner || u.id === me.id) && <button className="btn btn-link" onClick={() => setPhotoFor(u)}>Ảnh</button>}
                    {u.status === 'invited' && <button className="btn btn-link" onClick={() => resend(u)}>Gửi lại link</button>}
                    {owner && !u.is_owner && <button className="btn btn-link danger" onClick={() => remove(u)}>Xóa</button>}
                    {!owner && !u.is_owner && (!u.deleteRequested
                      ? <button className="btn btn-link danger" onClick={() => setAskDelete(u)}>Yêu cầu xóa</button>
                      : u.deleteRequestedBy === me.id && <button className="btn btn-link" onClick={() => clearRequest(u)}>Rút yêu cầu xóa</button>)}
                    {u.status === 'active' && (!u.is_owner || u.id === me.id) && <button className="btn btn-link" onClick={() => resetLink(u)}>Đặt lại mật khẩu</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <ReasonDialog open={Boolean(askDelete)} title={`Yêu cầu xóa tài khoản ${askDelete?.full_name ?? ''}`} confirmLabel="Gửi yêu cầu"
        description="Chủ sở hữu sẽ xem lý do và quyết định. Tài khoản vẫn được giữ cho đến lúc đó."
        onConfirm={async (reason) => { await adminApi.requestDelete(askDelete.id, reason); toast('Đã gửi yêu cầu cho Chủ sở hữu.'); refresh(); }}
        onClose={() => setAskDelete(null)} />
      <CreateUserModal full={full} open={creating} onClose={() => setCreating(false)}
        onCreated={(res) => { setCreating(false); setInviteResult({ ...res, name: res.user.full_name }); reload(); }} />
      <EditUserModal full={full} user={editing} isSelf={editing?.id === me.id} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); toast('Đã cập nhật tài khoản.'); reload(); }} />
      <AccountPhotoModal open={Boolean(photoFor)} target={photoFor} onClose={() => setPhotoFor(null)} onSaved={reload} />
      <Modal open={Boolean(inviteResult)} title={`Đường dẫn kích hoạt cho ${inviteResult?.name ?? ''}`} onClose={() => setInviteResult(null)}>
        {inviteResult && <CopyLink link={inviteResult.activationLink} emailSent={inviteResult.emailSent} hasEmail={inviteResult.hasEmail ?? Boolean(inviteResult.user?.email)} />}
        <div className="actions"><button className="btn btn-secondary" onClick={() => setInviteResult(null)}>Xong</button></div>
      </Modal>
      <Modal open={Boolean(resetResult)} title={`Đặt lại mật khẩu cho ${resetResult?.name ?? ''}`} onClose={() => setResetResult(null)}>
        {resetResult && <CopyLink kind="reset" link={resetResult.resetLink} />}
        <div className="actions"><button className="btn btn-secondary" onClick={() => setResetResult(null)}>Xong</button></div>
      </Modal>
    </section>
  );
}

function CreateUserModal({ full, open, onClose, onCreated }) {
  const blank = { fullName: '', email: '', phone: '', role: '' };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ name, value: form[name], error: errors[name], onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })) });
  const close = () => { setForm(blank); setErrors({}); setFormError(''); onClose(); };

  async function submit(e) {
    e.preventDefault();
    const found = validatePerson(form, { requireRole: true });
    setErrors(found); setFormError('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const res = await adminApi.createUser(form);
      setForm(blank);
      onCreated(res);
    } catch (err) {
      if (err.code === 'VALIDATION_ERROR' || err.code === 'EMAIL_TAKEN' || err.code === 'PHONE_TAKEN') setErrors(err.fieldErrors);
      setFormError(errorMessage(err));
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} title="Tạo tài khoản" onClose={close}>
      <form onSubmit={submit} noValidate>
        <p className="muted small">Người dùng đăng nhập bằng email hoặc số điện thoại, và nhận đường dẫn để tự đặt mật khẩu. Người thân cần số điện thoại; email là tùy chọn (dùng để tự lấy lại mật khẩu). Để liên kết người thân với người cao tuổi, hãy dùng tab “Người thân” trong hồ sơ.</p>
        <Alert>{formError}</Alert>
        <FormField label="Họ và tên" required {...field('fullName')} />
        <FormField as="select" label="Vai trò" required placeholder="Chọn…" options={roleOptions(full)} {...field('role')}
          hint={full ? undefined : 'Chỉ Quản trị viên mới tạo được tài khoản Quản trị viên.'} />
        <FormField type="tel" label="Số điện thoại" required={form.role === 'relative'} placeholder="VD: 0912 345 678" {...field('phone')} />
        <FormField type="email" label="Email" hint="Tùy chọn với người thân. Có email thì tự lấy lại được mật khẩu." {...field('email')} />
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={close}>Hủy</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo và lấy đường dẫn'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditUserModal({ full, user, isSelf, onClose, onSaved }) {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const current = form ?? (user && { fullName: user.full_name, email: user.email ?? '', phone: user.phone ?? '', role: user.role, status: user.status });
  const close = () => { setForm(null); setErrors({}); setFormError(''); onClose(); };

  async function submit(e) {
    e.preventDefault();
    const found = validatePerson(current);
    setErrors(found); setFormError('');
    if (Object.keys(found).length) return;
    const body = { fullName: current.fullName, phone: current.phone, email: current.email.trim() };
    if (!user.is_owner) body.role = current.role;
    if (current.status !== user.status) body.status = current.status;
    if (current.role === 'admin' && user.role !== 'admin' && !window.confirm(`Cấp quyền Quản trị viên cho ${user.full_name}? Quản trị viên có toàn quyền trên hệ thống.`)) return;
    const contactChanged = body.email !== (user.email ?? '') || (normalizePhone(body.phone) ?? '') !== (user.phone ?? '');
    if (contactChanged && user.status === 'active'
      && !window.confirm(`Đổi email hoặc số điện thoại đăng nhập của ${user.full_name}? Hãy chắc chắn đã xác nhận đúng người.`)) return;
    setBusy(true);
    try { await adminApi.updateUser(user.id, body); setForm(null); onSaved(); } catch (err) {
      if (err.fieldErrors) setErrors(err.fieldErrors);
      setFormError(errorMessage(err));
    } finally { setBusy(false); }
  }

  const set = (k) => (e) => setForm({ ...current, [k]: e.target.value });

  return (
    <Modal open={Boolean(user)} title="Sửa tài khoản" onClose={close}>
      {user && (
        <form onSubmit={submit} noValidate>
          <Alert>{formError}</Alert>
          {user.is_owner ? <Alert type="info">Đây là tài khoản {OWNER_LABEL}: không thể xóa, hạ quyền hoặc khóa.</Alert> : null}
          <FormField label="Họ và tên" value={current.fullName} onChange={set('fullName')} error={errors.fullName} />
          <FormField type="tel" label="Số điện thoại" required={current.role === 'relative'} value={current.phone} onChange={set('phone')} error={errors.phone} />
          <FormField type="email" label="Email" value={current.email} onChange={set('email')} error={errors.email}
            hint="Email và số điện thoại đều dùng để đăng nhập. Mọi thay đổi được ghi vào nhật ký." />
          {!user.is_owner && (
            <FormField as="select" label="Vai trò" options={roleOptions(full)} value={current.role} onChange={set('role')}
              hint={current.role === 'admin' && user.role !== 'admin' ? 'Người này sẽ có toàn quyền quản trị.' : undefined} />
          )}
          {user.status !== 'invited' && !isSelf && !user.is_owner && (
            <FormField as="select" label="Trạng thái" value={current.status} onChange={set('status')}
              options={[{ value: 'active', label: 'Đang hoạt động' }, { value: 'disabled', label: 'Khóa tài khoản' }]} />
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={close}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
