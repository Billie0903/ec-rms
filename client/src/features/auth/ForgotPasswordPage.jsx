import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { authApi } from '../../api/auth.js';
import { FormField } from '../../components/FormField.jsx';
import { Alert } from '../../components/StateViews.jsx';
import { validateForgot } from '../../validation/auth.js';
import { errorMessage } from '../../utils/messages.js';
import { AuthLayout } from '../../components/AuthLayout.jsx';

/**
 * "Quên mật khẩu?": an account with an email gets a reset link by email.
 * Without an email, the center checks who is asking and sends a link by Zalo.
 * The answer is the same either way, so the page never reveals which accounts exist.
 */
export default function ForgotPasswordPage() {
  const location = useLocation();
  const [identifier, setIdentifier] = useState(location.state?.identifier ?? '');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null); // { centerPhone }

  async function handleSubmit(e) {
    e.preventDefault();
    const found = validateForgot({ identifier });
    setError(found.identifier ?? '');
    setFormError('');
    if (found.identifier) return;
    setSubmitting(true);
    try {
      setDone(await authApi.forgotPassword(identifier.trim()));
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <AuthLayout>
        <div className="card auth-card">
          <h1>Kiểm tra email của bạn</h1>
          <p>Nếu tài khoản có email, chúng tôi vừa gửi đường dẫn đặt lại mật khẩu. Đường dẫn có hiệu lực 60 phút và chỉ dùng được một lần. Hãy xem cả thư mục Spam.</p>
          <div className="privacy-box">
            <p><strong>Đăng nhập bằng số điện thoại và chưa có email?</strong></p>
            <p className="small">
              Hãy gọi hoặc nhắn Zalo cho trung tâm{done.centerPhone && <> theo số <a href={`tel:${done.centerPhone.replace(/\s/g, '')}`}>{done.centerPhone}</a></>}.
              Sau khi xác nhận bạn là ai, nhân viên sẽ gửi đường dẫn đặt lại mật khẩu qua Zalo.
            </p>
          </div>
          <Link className="btn btn-secondary btn-block" to="/login">Về trang đăng nhập</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className="card auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Quên mật khẩu</h1>
        <p className="muted">Nhập email hoặc số điện thoại bạn dùng để đăng nhập.</p>
        <Alert>{formError}</Alert>
        <FormField label="Email hoặc số điện thoại" autoComplete="username" placeholder="VD: 0912 345 678"
          value={identifier} onChange={(e) => setIdentifier(e.target.value)} error={error} />
        <button className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Đang gửi…' : 'Gửi đường dẫn đặt lại'}
        </button>
        <p className="small"><Link to="/login">← Quay lại đăng nhập</Link></p>
      </form>
    </AuthLayout>
  );
}
