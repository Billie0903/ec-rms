import { useCallback, useEffect, useId, useState } from 'react';
import { authApi } from '../api/auth.js';
import { ApiError } from '../api/client.js';
import { validateChangePassword } from '../validation/auth.js';
import { errorMessage } from '../utils/messages.js';
import { FormField } from './FormField.jsx';
import { Alert } from './StateViews.jsx';
import './ChangePasswordModal.css';

const INITIAL_FORM = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

/** Accessible modal dialog allowing the signed-in user to change their password. */
export function ChangePasswordModal({ open, onClose }) {
  if (!open) return null;
  return <ChangePasswordDialog onClose={onClose} />;
}

function ChangePasswordDialog({ onClose }) {
  const titleId = useId();
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleClose = useCallback(() => {
    if (submitting) return;
    setForm(INITIAL_FORM);
    setErrors({});
    setServerError('');
    setSuccess(false);
    onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') handleClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleClose]);

  const update = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  function handleBackdropClick(e) {
    if (e.target === e.currentTarget) handleClose();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const found = validateChangePassword(form);
    setErrors(found);
    setServerError('');
    setSuccess(false);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await authApi.changePassword(form);
      setForm(INITIAL_FORM);
      setErrors({});
      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldErrs = err.fieldErrors;
        if (Object.keys(fieldErrs).length) {
          setErrors((prev) => ({ ...prev, ...fieldErrs }));
        } else {
          setServerError(errorMessage(err));
        }
      } else {
        setServerError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cp-modal-backdrop" onClick={handleBackdropClick}>
      <div className="card cp-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="cp-modal-header">
          <h2 id={titleId} className="cp-modal-title">Đổi mật khẩu</h2>
          <button
            type="button"
            className="cp-modal-close"
            aria-label="Đóng"
            onClick={handleClose}
            disabled={submitting}
          >
            ✕
          </button>
        </div>

        <Alert type="error">{serverError}</Alert>
        {success && <Alert type="success">Đã đổi mật khẩu thành công.</Alert>}

        <form onSubmit={handleSubmit} noValidate>
          <FormField
            label="Mật khẩu hiện tại"
            type="password"
            autoComplete="current-password"
            value={form.currentPassword}
            onChange={update('currentPassword')}
            error={errors.currentPassword}
          />
          <FormField
            label="Mật khẩu mới"
            type="password"
            autoComplete="new-password"
            hint="Ít nhất 8 ký tự, gồm cả chữ và số"
            value={form.newPassword}
            onChange={update('newPassword')}
            error={errors.newPassword}
          />
          <FormField
            label="Nhập lại mật khẩu mới"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={update('confirmPassword')}
            error={errors.confirmPassword}
          />

          <div className="cp-modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleClose}
              disabled={submitting}
            >
              Đóng
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Đang lưu…' : 'Đổi mật khẩu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ChangePasswordModal;
