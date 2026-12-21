import { useEffect, useId, useRef, useState } from 'react';
import { adminApi } from '../api/admin.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { formatPhone } from '../utils/formatPhone.js';
import { Avatar } from './Avatar.jsx';

const SHOWN = 8;

/**
 * Find an existing relative account by typing part of a name, phone number or email,
 * then pick it from the suggestions (mouse, or arrow keys + Enter). Already-linked people are left out.
 */
export function RelativePicker({ value, onChange, excludeIds = [], error }) {
  const id = useId();
  const [q, setQ] = useState('');
  const dq = useDebounce(q.trim(), 250);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);

  useEffect(() => {
    if (dq.length < 2) { setResults(null); return undefined; }
    let live = true;
    setLoading(true);
    adminApi.listRelativeAccounts({ q: dq })
      .then((rows) => { if (live) { setResults(rows.filter((u) => !excludeIds.includes(u.id))); setActive(0); } })
      .catch(() => { if (live) setResults([]); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // excludeIds is a new array on each render of the parent; the list only changes when the modal reopens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const shown = (results ?? []).slice(0, SHOWN);
  const choose = (u) => { onChange(u); setOpen(false); setQ(''); };

  function onKeyDown(e) {
    if (!open || !shown.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % shown.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + shown.length) % shown.length); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(shown[active]); }
    else if (e.key === 'Escape') setOpen(false);
  }

  if (value) {
    return (
      <div className="field">
        <label>Tài khoản người thân<span className="required" aria-hidden="true"> *</span></label>
        <div className="picker-chosen">
          <Avatar name={value.full_name} src={value.photo_url} size="sm" />
          <div>
            <strong>{value.full_name}</strong>
            <div className="muted small">{[formatPhone(value.phone), value.email].filter(Boolean).join(' · ')}
              {value.linkedResidents > 0 && ` · đang liên kết ${value.linkedResidents} người`}</div>
          </div>
          <button type="button" className="btn btn-link" onClick={() => onChange(null)}>Đổi</button>
        </div>
      </div>
    );
  }

  return (
    <div className="field picker" ref={boxRef}>
      <label htmlFor={id}>Tài khoản người thân<span className="required" aria-hidden="true"> *</span></label>
      <input id={id} className={error ? 'input input-invalid' : 'input'} type="search" autoComplete="off"
        placeholder="Gõ tên, số điện thoại hoặc email…" value={q}
        role="combobox" aria-expanded={open && dq.length >= 2} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && shown.length ? `${id}-opt-${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown} />
      {error ? <small className="field-error">{error}</small> : <small className="muted">Gõ ít nhất 2 ký tự để tìm.</small>}
      {open && dq.length >= 2 && (
        <ul className="picker-list" id={`${id}-list`} role="listbox">
          {loading && !results ? <li className="picker-note">Đang tìm…</li>
            : shown.length === 0 ? <li className="picker-note">Không tìm thấy. Hãy chọn “Tài khoản mới”.</li>
              : shown.map((u, i) => (
                <li key={u.id} id={`${id}-opt-${i}`} role="option" aria-selected={i === active}
                  className={i === active ? 'active' : undefined}
                  onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(u); }}>
                  <Avatar name={u.full_name} src={u.photo_url} size="sm" />
                  <div>
                    <strong>{u.full_name}</strong>
                    <div className="muted small">{[formatPhone(u.phone), u.email].filter(Boolean).join(' · ')}</div>
                  </div>
                </li>
              ))}
          {results && results.length > SHOWN && <li className="picker-note">Còn {results.length - SHOWN} kết quả nữa, gõ thêm để thu hẹp.</li>}
        </ul>
      )}
    </div>
  );
}
