import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { stockApi } from '../../api/stock.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { Modal } from '../../components/Modal.jsx';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { can } from '../../utils/permissions.js';
import { fold } from '../../utils/fold.js';
import { formatDate } from '../../utils/labels.js';
import { BatchAction } from './StockForms.jsx';
import { KIND, SOURCE, fmtDays, fmtMoney, fmtQty } from './stockLabels.js';

/** "Tồn kho": one row per item for each resident, and the center's own stock. Low rows come first. */
export function OverviewTab({ version, onChanged, onReceive, onIssue }) {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch(() => stockApi.overview(), [version]);
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const [kind, setKind] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [detail, setDetail] = useState(null);

  const rows = useMemo(() => {
    if (!data) return [];
    const words = fold(q).split(/\s+/).filter(Boolean);
    return data.rows.filter((r) => {
      if (owner === 'center' && r.residentId) return false;
      if (owner === 'residents' && !r.residentId) return false;
      if (kind && r.kind !== kind) return false;
      if (onlyLow && !r.low && !r.expiringSoon && !r.expired) return false;
      const text = fold(`${r.item} ${r.categoryName} ${r.residentName ?? 'trung tam'} ${r.residentCode ?? ''}`);
      return words.every((w) => text.includes(w));
    });
  }, [data, q, owner, kind, onlyLow]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const lowCount = data.rows.filter((r) => r.low).length;
  const totalValue = data.rows.filter((r) => !r.residentId).reduce((s, r) => s + r.value, 0);

  return (
    <>
      <div className="stock-summary">
        <div className="stat"><span className="stat-value">{data.rows.length}</span><span className="muted small">dòng tồn kho</span></div>
        <div className={lowCount ? 'stat stat-warn' : 'stat'}><span className="stat-value">{lowCount}</span><span className="muted small">sắp hết (dưới {data.settings.restockDays} ngày hoặc dưới mức tối thiểu)</span></div>
        <div className="stat"><span className="stat-value">{fmtMoney(totalValue)}</span><span className="muted small">giá trị hàng của trung tâm</span></div>
      </div>

      <div className="toolbar">
        <input className="input search" type="search" placeholder="Tìm thuốc, vật tư, tên người cao tuổi…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm trong kho" />
        <select className="input" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Của ai">
          <option value="">Tất cả</option>
          <option value="residents">Của từng người</option>
          <option value="center">Hàng chung của trung tâm</option>
        </select>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại">
          <option value="">Thuốc và vật tư</option>
          <option value="medicine">Chỉ thuốc</option>
          <option value="supply">Chỉ vật tư</option>
        </select>
        <label className="check"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Chỉ hiện cần chú ý</label>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={data.rows.length ? 'Không có dòng nào khớp.' : 'Kho chưa có gì.'}
          message={data.rows.length ? 'Thử bỏ bớt bộ lọc.' : 'Bấm “Nhận hàng” để ghi thuốc hoặc vật tư đầu tiên.'} />
      ) : (
        <div className="table-wrap">
          <table className="table stock-table">
            <thead>
              <tr><th>Thuốc / vật tư</th><th>Của</th><th className="num">Còn dùng được</th><th>Đủ dùng</th><th>Hạn gần nhất</th><th className="num">Giá trị</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.itemId}-${r.residentId ?? 'c'}`} className={r.low ? 'row-low' : undefined}>
                  <td>
                    <strong>{r.item}</strong>
                    <div className="muted small">{KIND[r.kind]} · {r.categoryName}</div>
                  </td>
                  <td>{r.residentId ? <><Link to={`/residents/${r.residentId}?tab=medications`}>{r.residentName}</Link><div className="muted small">{r.residentCode}</div></> : <span className="center-tag">Trung tâm</span>}</td>
                  <td className="num">
                    {fmtQty(r.usable, r.unit)}
                    {r.expired > 0 && <div className="danger-text small">{fmtQty(r.expired, r.unit)} đã hết hạn</div>}
                  </td>
                  <td>
                    {r.residentId
                      ? (r.daysLeft != null ? <span className={r.low ? 'pill pill-warn' : 'pill'}>{fmtDays(r.daysLeft)}</span> : <span className="muted small">{r.dailyUse ? '—' : 'không theo lịch'}</span>)
                      : (r.minQuantity != null ? <span className={r.low ? 'pill pill-warn' : 'pill'}>{r.low ? 'Dưới' : 'Trên'} mức {fmtQty(r.minQuantity)}</span> : <span className="muted small">—</span>)}
                    {r.dailyUse && <div className="muted small">{fmtQty(r.dailyUse, r.unit)}/ngày</div>}
                  </td>
                  <td>{r.nextExpiry ? <span className={r.expiringSoon ? 'pill pill-warn' : undefined}>{formatDate(r.nextExpiry)}</span> : '—'}</td>
                  <td className="num">{r.value ? fmtMoney(r.value) : '—'}</td>
                  <td className="row-actions">
                    <button className="btn btn-link" onClick={() => setDetail(r)}>Chi tiết</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <BatchesModal row={detail} onClose={() => setDetail(null)} onChanged={() => { onChanged(); }}
        canReceive={can(user, 'stock.receive')} canIssue={can(user, 'stock.issue')} canManage={can(user, 'stock.manage')}
        onReceive={(p) => { setDetail(null); onReceive(p); }} onIssue={(p) => { setDetail(null); onIssue(p); }} />
    </>
  );
}

/** The batches behind one row: where each came from, when it expires, and what can be done with it. */
function BatchesModal({ row, onClose, onChanged, canReceive, canIssue, canManage, onReceive, onIssue }) {
  const [showFinished, setShowFinished] = useState(false);
  const [action, setAction] = useState(null); // { batch, kind }
  const [version, setVersion] = useState(0);
  const { data, loading, error } = useFetch(
    () => (row ? stockApi.batches({ itemId: row.itemId, residentId: row.residentId ?? undefined, center: !row.residentId, includeFinished: showFinished }) : Promise.resolve([])),
    [row, showFinished, version],
  );
  const done = () => { setAction(null); setVersion((v) => v + 1); onChanged(); };

  return (
    <Modal open={Boolean(row)} onClose={() => { setAction(null); onClose(); }} title={row ? `${row.item} · ${row.residentName ?? 'Trung tâm'}` : ''} className="modal-wide">
      {row && (
        <>
          <div className="row-actions batch-toolbar">
            {canReceive && <button className="btn btn-secondary" onClick={() => onReceive({ itemId: row.itemId, residentId: row.residentId })}>+ Nhận thêm</button>}
            {canIssue && <button className="btn btn-secondary" onClick={() => onIssue({ itemId: row.itemId, residentId: row.residentId })}>Xuất dùng</button>}
            <label className="check"><input type="checkbox" checked={showFinished} onChange={(e) => setShowFinished(e.target.checked)} /> Hiện cả lô đã hết</label>
          </div>
          {loading && !data ? <Loading /> : error ? <ErrorState message={error.message} /> : data.length === 0 ? (
            <EmptyState title="Chưa có lô nào." message={row.residentId ? 'Người này có đơn thuốc dùng mặt hàng này nhưng kho chưa có. Hãy nhận hàng hoặc báo gia đình.' : undefined} />
          ) : (
            <ul className="batch-list">
              {data.map((b) => (
                <li key={b.id} className={b.finishedAt ? 'finished' : undefined}>
                  <div className="batch-head">
                    <strong>{fmtQty(b.quantityLeft, row.unit)}</strong>
                    <span className="muted"> / {fmtQty(b.quantityReceived)} đã nhận</span>
                    <span className="pill">{SOURCE[b.source]}</span>
                    {b.finishedAt && <span className="pill">Đã hết</span>}
                  </div>
                  <dl className="batch-facts">
                    <div><dt>Nhận</dt><dd>{formatDate(b.receivedAt, true)} · {b.receivedByName}</dd></div>
                    {b.broughtBy && <div><dt>{b.source === 'family' ? 'Người mang' : 'Nơi mua'}</dt><dd>{b.broughtBy}</dd></div>}
                    <div><dt>Hạn dùng</dt><dd>{formatDate(b.expiryDate)}{b.useBy && ` · sau khi mở dùng đến ${formatDate(b.useBy)}`}</dd></div>
                    {b.openedAt && <div><dt>Mở ngày</dt><dd>{formatDate(b.openedAt)}</dd></div>}
                    {b.lotNumber && <div><dt>Số lô</dt><dd>{b.lotNumber}</dd></div>}
                    {b.unitPrice != null && <div><dt>Đơn giá</dt><dd>{fmtMoney(b.unitPrice)} · còn {fmtMoney(b.unitPrice * b.quantityLeft)}</dd></div>}
                    {b.note && <div className="wide"><dt>Ghi chú</dt><dd>{b.note}</dd></div>}
                  </dl>
                  {!b.finishedAt && action?.batch.id !== b.id && (
                    <div className="row-actions">
                      {canIssue && !b.openedAt && <button className="btn btn-link" onClick={() => setAction({ batch: b, kind: 'open' })}>Ghi ngày mở</button>}
                      {canManage && <button className="btn btn-link" onClick={() => setAction({ batch: b, kind: 'count' })}>Kiểm kê</button>}
                      {canManage && <button className="btn btn-link" onClick={() => setAction({ batch: b, kind: 'discard' })}>Hủy bỏ</button>}
                      {canManage && b.residentId && <button className="btn btn-link" onClick={() => setAction({ batch: b, kind: 'return' })}>Trả gia đình</button>}
                    </div>
                  )}
                  {action?.batch.id === b.id && <BatchAction batch={b} action={action.kind} unit={row.unit} onDone={done} onCancel={() => setAction(null)} />}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}
