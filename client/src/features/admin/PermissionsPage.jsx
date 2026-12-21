import { useEffect, useState } from 'react';
import { adminApi } from '../../api/admin.js';
import { useToast } from '../../hooks/useToast.jsx';
import { ErrorState, Loading } from '../../components/StateViews.jsx';
import { ROLE_LABELS, errorMessage } from '../../utils/messages.js';
import './permissions.css';

/** Columns shown: Admins (always everything, locked) and the roles that can be switched. Relatives only use the family portal. */
const COLUMNS = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse'];

/**
 * "Phân quyền": one switch per role and action. Switching something on also switches on what it needs;
 * switching it off also switches off what depends on it. Every change is kept in "Nhật ký".
 */
export default function PermissionsPage() {
  const toast = useToast();
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');

  const load = () => { setError(null); adminApi.getPermissions().then(setBoard).catch(setError); };
  useEffect(load, []);

  if (error) return <ErrorState message={errorMessage(error)} onRetry={load} />;
  if (!board) return <Loading />;

  const labelOf = Object.fromEntries(board.groups.flatMap((g) => g.items.map((i) => [i.key, i.label])));

  async function flip(role, item) {
    const on = !board.cells[role][item.key].on;
    if (on && item.medical && role === 'office'
      && !window.confirm(`“${item.label}” cho phép xem dữ liệu sức khỏe. Văn phòng thường không cần quyền này. Theo Nghị định 13/2023, chỉ người cần cho công việc mới được xem. Vẫn bật?`)) return;
    setBusy(`${role}:${item.key}`);
    try {
      const res = await adminApi.setPermission({ role, permission: item.key, allowed: on });
      setBoard(res.board);
      const extra = Object.keys(res.changed).filter((k) => k !== item.key);
      toast(extra.length
        ? `${on ? 'Đã bật' : 'Đã tắt'} cho ${ROLE_LABELS[role]}. ${on ? 'Bật thêm' : 'Tắt thêm'}: ${extra.map((k) => labelOf[k]).join(', ')}.`
        : `${on ? 'Đã bật' : 'Đã tắt'} cho ${ROLE_LABELS[role]}.`);
    } catch (err) { toast(errorMessage(err), 'error'); } finally { setBusy(''); }
  }

  async function reset() {
    if (!window.confirm('Đưa mọi vai trò về quyền mặc định? Các thay đổi trước đó vẫn được lưu trong nhật ký.')) return;
    setBusy('reset');
    try { setBoard(await adminApi.resetPermissions()); toast('Đã khôi phục quyền mặc định.'); } catch (err) { toast(errorMessage(err), 'error'); } finally { setBusy(''); }
  }

  const changedCount = board.editableRoles.reduce((n, r) => n + Object.values(board.cells[r]).filter((c) => c.on !== c.default).length, 0);

  return (
    <section>
      <div className="page-header">
        <h1>Phân quyền</h1>
        <button className="btn btn-secondary" onClick={reset} disabled={busy !== '' || changedCount === 0}>Khôi phục mặc định</button>
      </div>
      <p className="muted">
        Bật hoặc tắt từng việc cho mỗi vai trò. Thay đổi có hiệu lực ngay trên máy chủ; người đang đăng nhập thấy nút mới sau khi tải lại trang.
        Mọi thay đổi được ghi vào <a href="/admin/audit">Nhật ký</a>.
      </p>
      <div className="perm-legend muted small">
        <span><span className="perm-dot" /> khác mặc định</span>
        <span><span className="perm-medical">Y tế</span> dữ liệu sức khỏe</span>
        <span>🔒 cố định: Quản trị viên luôn có toàn quyền; người thân chỉ dùng trang gia đình.</span>
        {changedCount > 0 && <strong>{changedCount} thay đổi so với mặc định</strong>}
      </div>

      <div className="card table-scroll perm-board">
        <table className="table">
          <thead>
            <tr>
              <th>Việc được làm</th>
              {COLUMNS.map((r) => <th key={r} className="perm-col">{ROLE_LABELS[r]}</th>)}
            </tr>
          </thead>
          {board.groups.filter((g) => g.key !== 'portal').map((g) => (
            <tbody key={g.key}>
              <tr className="perm-group"><th colSpan={COLUMNS.length + 1}>{g.label}</th></tr>
              {g.items.map((item) => (
                <tr key={item.key}>
                  <td>
                    {item.label}
                    {item.medical && <span className="perm-medical">Y tế</span>}
                    {item.needs.length > 0 && <div className="muted small">Cần: {item.needs.map((k) => labelOf[k]).join(', ')}</div>}
                  </td>
                  {COLUMNS.map((role) => {
                    const cell = board.cells[role][item.key];
                    const name = `${item.label} – ${ROLE_LABELS[role]}`;
                    return (
                      <td key={role} className="perm-col">
                        {cell.locked ? (
                          <span className={cell.on ? 'perm-lock on' : 'perm-lock'} title="Cố định" aria-label={`${name}: ${cell.on ? 'có' : 'không'} (cố định)`}>
                            {cell.on ? '✓' : '–'} 🔒
                          </span>
                        ) : (
                          <button type="button" role="switch" aria-checked={cell.on} aria-label={name}
                            className={`switch${cell.on ? ' on' : ''}`} disabled={busy !== ''} onClick={() => flip(role, item)}>
                            <span className="switch-knob" />
                          </button>
                        )}
                        {cell.on !== cell.default && <span className="perm-dot" title={`Mặc định: ${cell.default ? 'bật' : 'tắt'}`} />}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
