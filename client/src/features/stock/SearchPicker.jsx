import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { fold } from '../../utils/fold.js';

const SHOWN = 8;

/**
 * Pick one entry from a list already loaded, by typing part of it (accents optional).
 * items: [{ id, text, sub? }]; value: the chosen id or ''.
 */
export function SearchPicker({ label, items, value, onChange, placeholder = 'Gõ để tìm…', required, error, hint, disabled }) {
  const id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);
  const chosen = items.find((i) => String(i.id) === String(value));

  const matches = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const list = words.length ? items.filter((i) => { const t = fold(`${i.text} ${i.sub ?? ''}`); return words.every((w) => t.includes(w)); }) : items;
    return list;
  }, [items, q]);
  const shown = matches.slice(0, SHOWN);

  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const choose = (i) => { onChange(String(i.id)); setOpen(false); setQ(''); };

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % Math.max(shown.length, 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + shown.length) % Math.max(shown.length, 1)); }
    else if (e.key === 'Enter' && open && shown[active]) { e.preventDefault(); choose(shown[active]); }
    else if (e.key === 'Escape') setOpen(false);
  }

  const labelEl = <label htmlFor={id}>{label}{required && <span className="required" aria-hidden="true"> *</span>}</label>;

  if (chosen) {
    return (
      <div className="field">
        {labelEl}
        <div className="picker-chosen">
          <div>
            <strong>{chosen.text}</strong>
            {chosen.sub && <div className="muted small">{chosen.sub}</div>}
          </div>
          {!disabled && <button type="button" className="btn btn-link" onClick={() => onChange('')}>Đổi</button>}
        </div>
        {hint && <small className="muted">{hint}</small>}
      </div>
    );
  }

  return (
    <div className="field picker" ref={boxRef}>
      {labelEl}
      <input id={id} className={error ? 'input input-invalid' : 'input'} type="search" autoComplete="off" placeholder={placeholder} value={q}
        role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-invalid={Boolean(error)}
        aria-activedescendant={open && shown.length ? `${id}-opt-${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown} disabled={disabled} />
      {error ? <small className="field-error">{error}</small> : hint && <small className="muted">{hint}</small>}
      {open && (
        <ul className="picker-list" id={`${id}-list`} role="listbox">
          {shown.length === 0 ? <li className="picker-note">Không tìm thấy.</li> : shown.map((i, n) => (
            <li key={i.id} id={`${id}-opt-${n}`} role="option" aria-selected={n === active} className={n === active ? 'active' : undefined}
              onMouseEnter={() => setActive(n)} onMouseDown={(e) => { e.preventDefault(); choose(i); }}>
              <div>
                <strong>{i.text}</strong>
                {i.sub && <div className="muted small">{i.sub}</div>}
              </div>
            </li>
          ))}
          {matches.length > SHOWN && <li className="picker-note">Còn {matches.length - SHOWN} kết quả nữa, gõ thêm để thu hẹp.</li>}
        </ul>
      )}
    </div>
  );
}
