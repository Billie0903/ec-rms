import { useState } from 'react';
import { FormField } from './FormField.jsx';

/** An eye icon. With `crossed`, a line through it (password is showing; press to hide). */
function EyeIcon({ crossed }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

/** A password field with an eye button, so people can check what they typed. */
export function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-input">
      <FormField {...props} type={visible ? 'text' : 'password'} />
      <button type="button" className="password-toggle" onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} title={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={visible}>
        <EyeIcon crossed={visible} />
      </button>
    </div>
  );
}
