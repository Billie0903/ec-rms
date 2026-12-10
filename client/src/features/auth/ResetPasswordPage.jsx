import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { authApi } from '../../api/auth.js';
import { homePathFor, useAuth } from '../../hooks/useAuth.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, Loading } from '../../components/StateViews.jsx';
import { validateReset } from '../../validation/auth.js';
import { errorMessage } from '../../utils/messages.js';

const LINK_ERRORS = {
  NOT_FOUND: 'Đường dẫn đặt lại mật khẩu không hợp lệ.',
  GONE: 'Đường dẫn đã được sử dụng hoặc đã hết hạn. Vui lòng yêu cầu đường dẫn mới.',
  FORBIDDEN: 'Tài khoản này không thể đăng nhập. Vui lòng liên hệ trung tâm.',
};

/** Set a new password from a reset link (emailed, or sent by the center over Zalo). */
export default function ResetPasswordPage() {
  const { token } = useParams();
  const { resetPassword } = useAuth();
  const navigate = useNavigate();

  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    authApi.checkReset(token).then(setInfo).catch((err) => setLoadError(errorMessage(err, LINK_ERRORS)));
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    const found = validateReset(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) return;
    setSubmitting(true);
    try {
      const user = await resetPassword({ token, ...form });
      navigate(homePathFor(user), { replace: true });
    } catch (err) {
      if (err.code === 'VALIDATION_ERROR') setErrors(err.fieldErrors);
      setFormError(errorMessage(err, LINK_ERRORS));
    } finally {
      setSubmitting(false);
    }
  }

  if (!info && !loadError) return <Loading label="Đang kiểm tra đường dẫn…" />;

  if (loadError) {
    return (
      <div className="auth-page">
        <div className="card auth-card">
          <h1>Đặt lại mật khẩu</h1>
          <Alert>{loadError}</Alert>
          <Link className="btn btn-primary btn-block" to="/forgot-password">Yêu cầu đường dẫn mới</Link>
          <Link className="btn btn-secondary btn-block" to="/login">Về trang đăng nhập</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Đặt lại mật khẩu</h1>
        <p>Xin chào <strong>{info.fullName}</strong>, hãy chọn mật khẩu mới.</p>
        <Alert>{formError}</Alert>
        {/* Teammate piece: swap these two fields for <PasswordInput> (show/hide button). See docs/TEAM_GUIDE.md. */}
        <FormField label="Mật khẩu mới" type="password" autoComplete="new-password" hint="Ít nhất 8 ký tự, gồm cả chữ và số."
          value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
        <FormField label="Nhập lại mật khẩu" type="password" autoComplete="new-password"
          value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} error={errors.confirmPassword} />
        <p className="muted small">Sau khi đổi, các thiết bị khác đang đăng nhập tài khoản này sẽ bị đăng xuất.</p>
        <button className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Đang lưu…' : 'Lưu mật khẩu và đăng nhập'}
        </button>
      </form>
    </div>
  );
}
