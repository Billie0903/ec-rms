import './AuthLayout.css';

/**
 * Shared frame for the sign-in pages (login, forgot, activate, reset).
 * Desktop: a photo panel on the left that slowly fades and zooms in, the form on the right.
 * Phone: the photo becomes a short band at the top that fades into the page.
 *
 * The photo comes from VITE_LOGIN_BG (defaults to an opening-day photo on the center's own
 * website). If it can't load, the panel keeps its green gradient, so nothing looks broken.
 */
const LOGIN_BG = import.meta.env.VITE_LOGIN_BG
  ?? 'https://saomainoibai.com/wp-content/uploads/2026/10/DKH_1763-1536x1016.jpg';
const CENTER_PHONE = import.meta.env.VITE_CENTER_PHONE ?? '';

export function AuthLayout({ children }) {
  return (
    <div className="auth-shell">
      <aside className="auth-hero" aria-hidden="true">
        {LOGIN_BG && <div className="auth-hero-img" style={{ backgroundImage: `url("${LOGIN_BG}")` }} />}
        <div className="auth-hero-shade" />
        <div className="auth-hero-text">
          <p className="auth-brand"><span className="auth-brand-mark">SM</span> Sao Mai Nội Bài</p>
          <h2 className="auth-hero-title">Chăm sóc tận tâm,<br />gia đình luôn an tâm</h2>
          <ul className="auth-hero-points">
            <li>Hồ sơ, thuốc và sinh hiệu ở một nơi</li>
            <li>Người thân xem tin tức hằng tuần</li>
            <li>Dữ liệu sức khỏe được bảo mật</li>
          </ul>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-panel">
          <p className="auth-brand auth-brand-mobile"><span className="auth-brand-mark">SM</span> Sao Mai Nội Bài</p>
          {children}
          <p className="auth-foot small muted">
            {CENTER_PHONE
              ? <>Cần hỗ trợ? Gọi trung tâm <a href={`tel:${CENTER_PHONE.replace(/\s/g, '')}`}>{CENTER_PHONE}</a></>
              : 'Cần hỗ trợ? Vui lòng liên hệ trung tâm.'}
          </p>
        </div>
      </main>
    </div>
  );
}
