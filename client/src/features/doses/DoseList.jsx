import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dosesApi } from '../../api/doses.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Badge } from '../../components/Badge.jsx';
import { DOSE_STATUS, ROUTE, timeOf } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';
import { validateDoseNote } from '../../validation/dose.js';
import { centerMinutesNow, isLate } from './doseTime.js';
import './doses.css';

/**
 * Doses of one day, grouped by time. Each dose is recorded as given, refused or missed;
 * refused and missed ask for a short reason. Used by "Thuốc hôm nay" and the resident's Thuốc tab.
 */
export default function DoseList({ day, canRecord, showResident = true, onChange }) {
  const nowMinutes = centerMinutesNow();
  const groups = [];
  for (const d of day.doses) {
    const last = groups[groups.length - 1];
    if (last?.time === d.time) last.doses.push(d); else groups.push({ time: d.time, doses: [d] });
  }

  return (
    <div className="dose-groups">
      {groups.map((g) => (
        <section key={g.time} className="dose-group">
          <h3 className="dose-time">{g.time}</h3>
          <ul className="dose-list">
            {g.doses.map((d) => (
              <DoseRow key={`${d.medicationId}-${d.time}`} dose={d} date={day.date} canRecord={canRecord} showResident={showResident}
                late={isLate(d, day.date, day.today, nowMinutes)} onChange={onChange} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DoseRow({ dose, date, canRecord, showResident, late, onChange }) {
  const toast = useToast();
  const [editing, setEditing] = useState(!dose.record);
  const [reasonFor, setReasonFor] = useState(null); // 'refused' | 'missed' while typing a reason
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(status) {
    const problem = validateDoseNote(status, note);
    if (problem) { setNoteError(problem); return; }
    setBusy(true);
    try {
      const saved = await dosesApi.record(dose.medicationId, { date, time: dose.time, status, note: status === 'given' ? undefined : note.trim() });
      toast(`${dose.name}: ${DOSE_STATUS[status].toLowerCase()}.`);
      setEditing(false); setReasonFor(null); setNote(''); setNoteError('');
      onChange?.(saved);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const r = dose.record;
  return (
    <li className={`dose-row${late ? ' late' : ''}${r ? ` done-${r.status}` : ''}`}>
      <div className="dose-main">
        {showResident && (
          <div className="dose-who">
            <Link to={`/residents/${dose.residentId}?tab=medications`}><strong>{dose.residentName}</strong></Link>
            <span className="muted"> · {dose.bedCode || 'Chưa xếp giường'}</span>
          </div>
        )}
        <div>
          <strong>{dose.name}</strong> · {dose.dosage} <span className="muted">({ROUTE[dose.route]})</span>
          {dose.stockDaysLeft != null && dose.stockDaysLeft <= 3 && (
            <span className="stock-warn" title="Thuốc của người này trong kho sắp hết">{dose.stockDaysLeft < 1 ? 'Kho: hết hôm nay' : `Kho: còn ~${Math.floor(dose.stockDaysLeft)} ngày`}</span>
          )}
        </div>
        {dose.instructions && <div className="small muted">{dose.instructions}</div>}
        {r && !editing && (
          <div className="small dose-record">
            <Badge value={r.status} label={DOSE_STATUS[r.status]} />
            {r.note && <span> “{r.note}”</span>}
            <span className="muted"> · {r.recordedByName || 'Không rõ'} lúc {timeOf(r.recordedAt)}</span>
          </div>
        )}
        {!r && late && <div className="small"><span className="pill pill-red">Quá giờ</span></div>}
      </div>

      {canRecord && (editing ? (
        <div className="dose-actions">
          {reasonFor ? (
            <div className="dose-reason">
              <input className="input" autoFocus placeholder={reasonFor === 'refused' ? 'Lý do từ chối' : 'Lý do bỏ lỡ'} aria-label="Lý do"
                value={note} maxLength={255} onChange={(e) => { setNote(e.target.value); setNoteError(''); }}
                aria-invalid={Boolean(noteError)} />
              {noteError && <small className="field-error">{noteError}</small>}
              <div className="dose-buttons">
                <button className="btn btn-secondary" disabled={busy} onClick={() => { setReasonFor(null); setNoteError(''); }}>Hủy</button>
                <button className="btn btn-primary" disabled={busy} onClick={() => save(reasonFor)}>Lưu</button>
              </div>
            </div>
          ) : (
            <div className="dose-buttons">
              <button className="btn btn-primary" disabled={busy} onClick={() => save('given')}>Đã cho uống</button>
              <button className="btn btn-secondary" disabled={busy} onClick={() => setReasonFor('refused')}>Từ chối</button>
              <button className="btn btn-secondary" disabled={busy} onClick={() => setReasonFor('missed')}>Bỏ lỡ</button>
              {r && <button className="btn btn-link" onClick={() => setEditing(false)}>Hủy</button>}
            </div>
          )}
        </div>
      ) : (
        <button className="btn btn-link" onClick={() => setEditing(true)}>Sửa</button>
      ))}
    </li>
  );
}
