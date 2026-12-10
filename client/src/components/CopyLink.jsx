import { useState } from 'react';

const KINDS = {
  activate: { label: 'Đường dẫn kích hoạt', expiry: 'hết hạn sau 72 giờ', emailed: 'Đã gửi email kích hoạt.' },
  reset: { label: 'Đường dẫn đặt lại mật khẩu', expiry: 'hết hạn sau 60 phút', emailed: 'Đã gửi email đặt lại mật khẩu.' },
};

/**
 * Shows a one-time link with a copy button (to paste into Zalo).
 * emailSent: true when it was emailed; hasEmail: false when the account has no email at all.
 */
export function CopyLink({ link, emailSent, hasEmail = true, kind = 'activate' }) {
  const [copied, setCopied] = useState(false);
  const k = KINDS[kind];
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  }
  const note = !hasEmail ? 'Tài khoản này không có email.' : emailSent ? k.emailed : emailSent === false ? 'Chưa gửi được email (máy chủ chưa cấu hình email).' : '';
  return (
    <div className="copy-link">
      <p className="small">
        {note && `${note} `}Sao chép đường dẫn để gửi qua Zalo. Đường dẫn chỉ dùng một lần và {k.expiry}.
      </p>
      <div className="copy-row">
        <input className="input" readOnly value={link} aria-label={k.label} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn-primary" onClick={copy}>{copied ? 'Đã sao chép ✓' : 'Sao chép'}</button>
      </div>
    </div>
  );
}
