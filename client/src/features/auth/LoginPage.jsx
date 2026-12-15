import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { homePathFor, useAuth } from '../../hooks/useAuth.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert } from '../../components/StateViews.jsx';
import { validateLogin } from '../../validation/auth.js';
import { errorMessage } from '../../utils/messages.js';
import { PasswordInput } from '../../components/PasswordInput.jsx';
import { AuthLayout } from '../../components/AuthLayout.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    const found = validateLogin(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const user = await login(form.identifier.trim(), form.password);
      navigate(location.state?.from?.pathname || homePathFor(user), { replace: true });
    } catch (err) {
      setFormError(errorMessage(err, {
        UNAUTHORIZED: 'Email/số điện thoại hoặc mật khẩu không đúng.',
        FORBIDDEN: 'Tài khoản đã bị khóa. Vui lòng liên hệ trung tâm.',
      }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <form className="card auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Chào mừng trở lại</h1>
        <p className="muted">Đăng nhập để tiếp tục vào EC-RMS.</p>

        <Alert>{formError}</Alert>

        <FormField label="Email hoặc số điện thoại" autoComplete="username" placeholder="VD: 0912 345 678"
          value={form.identifier} onChange={update('identifier')} error={errors.identifier} />
        <PasswordInput label="Mật khẩu" autoComplete="current-password" value={form.password} onChange={update('password')} error={errors.password} />
        <p className="auth-forgot"><Link to="/forgot-password" state={{ identifier: form.identifier }}>Quên mật khẩu?</Link></p>

        <button className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
        <p className="muted small">Người thân chưa có tài khoản? Trung tâm sẽ gửi đường dẫn kích hoạt qua email hoặc Zalo.</p>
      </form>
    </AuthLayout>
  );
}
