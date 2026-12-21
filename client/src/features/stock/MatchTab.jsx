import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { stockApi } from '../../api/stock.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { errorMessage } from '../../utils/messages.js';
import { fold } from '../../utils/fold.js';
import { SearchPicker } from './SearchPicker.jsx';

/**
 * "Ghép thuốc với kho": tell the app which stock item each prescription uses and how much one dose takes,
 * so that recording a dose as given takes it from stock. Unmatched medicines are listed first.
 */
export function MatchTab({ onChanged }) {
  const { data, loading, error, reload } = useFetch(() => stockApi.matchList(), []);
  const [q, setQ] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(true);

  const choices = useMemo(() => (data?.items ?? []).filter((i) => i.kind === 'medicine').map((i) => ({ id: i.id, text: i.label, sub: i.categoryName, unit: i.unit, perDose: i.countPerDose })), [data]);
  const rows = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return (data?.medications ?? []).filter((m) => (!onlyOpen || !m.itemId) && words.every((w) => fold(`${m.name} ${m.dosage} ${m.residentName} ${m.residentCode}`).includes(w)));
  }, [data, q, onlyOpen]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const unmatched = data.medications.filter((m) => !m.itemId).length;

  return (
    <>
      <p className="muted small">
        Còn <strong>{unmatched}</strong> / {data.medications.length} thuốc đang dùng chưa ghép với kho. Thuốc chưa ghép vẫn cho uống bình thường, chỉ là không tự trừ kho và không báo sắp hết.
        Gợi ý được điền sẵn theo tên: kiểm tra rồi bấm Lưu. Thiếu mặt hàng thì thêm ở thẻ Danh mục.
      </p>
      <div className="toolbar">
        <input className="input search" type="search" placeholder="Tìm tên thuốc hoặc người cao tuổi…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm thuốc" />
        <label className="check"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Chỉ thuốc chưa ghép</label>
      </div>
      {rows.length === 0 ? <EmptyState title={onlyOpen && unmatched === 0 ? 'Mọi thuốc đều đã ghép với kho.' : 'Không có thuốc nào khớp.'} /> : (
        <ul className="match-list">
          {rows.map((m) => <MatchRow key={m.id} m={m} choices={choices} onSaved={() => { reload(); onChanged(); }} />)}
        </ul>
      )}
    </>
  );
}

function MatchRow({ m, choices, onSaved }) {
  const toast = useToast();
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setItemId(String(m.itemId ?? m.suggestion ?? ''));
    const suggested = choices.find((c) => c.id === (m.itemId ?? m.suggestion));
    setQty(m.doseQty ?? (suggested && !suggested.perDose ? 1 : m.suggestedQty) ?? '');
  }, [m, choices]);
  const item = choices.find((c) => String(c.id) === itemId);

  async function save(unlink = false) {
    setError('');
    if (!unlink) {
      if (!itemId) { setError('Chọn mặt hàng trong kho.'); return; }
      if (!(Number(qty) > 0)) { setError('Nhập lượng dùng mỗi liều, ví dụ 1 hoặc 0.5.'); return; }
    }
    setBusy(true);
    try {
      await stockApi.linkMedication(m.id, unlink ? { itemId: null } : { itemId: Number(itemId), doseQty: qty });
      toast(unlink ? 'Đã bỏ ghép.' : `Đã ghép ${m.name} của ${m.residentName}.`);
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <li className={m.itemId ? 'match-row matched' : 'match-row'}>
      <div className="match-med">
        <strong>{m.name}</strong> <span className="muted">{m.dosage}</span>
        <div className="small"><Link to={`/residents/${m.residentId}?tab=medications`}>{m.residentName}</Link> <span className="muted">{m.residentCode} · {(m.timesOfDay ?? []).join(', ')}</span></div>
        {!m.itemId && m.suggestion && <span className="pill">Gợi ý theo tên</span>}
      </div>
      <div className="match-item">
        <SearchPicker label="Mặt hàng trong kho" items={choices} value={itemId} onChange={setItemId} placeholder="Gõ tên thuốc…" />
      </div>
      <div className="match-qty field">
        <label htmlFor={`qty-${m.id}`}>Mỗi liều</label>
        <div className="qty-input">
          <input id={`qty-${m.id}`} className="input" type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} />
          <span className="muted small">{item?.unit}</span>
        </div>
        {item && !item.perDose && <small className="muted">Dùng dần, không trừ theo liều</small>}
      </div>
      <div className="row-actions">
        <button className="btn btn-primary" disabled={busy} onClick={() => save()}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        {m.itemId && <button className="btn btn-link" disabled={busy} onClick={() => save(true)}>Bỏ ghép</button>}
      </div>
      {error && <small className="field-error match-error">{error}</small>}
    </li>
  );
}
