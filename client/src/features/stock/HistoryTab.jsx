import { useState } from 'react';
import { stockApi } from '../../api/stock.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useToast } from '../../hooks/useToast.jsx';
import { EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { errorMessage } from '../../utils/messages.js';
import { formatDate } from '../../utils/labels.js';
import { SearchPicker } from './SearchPicker.jsx';
import { itemChoices, residentChoices } from './StockForms.jsx';
import { MOVE, fmtMoney, fmtQty, todayIso } from './stockLabels.js';

const monthStart = () => `${todayIso().slice(0, 8)}01`;

/** Every change to stock, and what the center paid for residents when their own medicine ran out. */
export function HistoryTab({ lists, version }) {
  const toast = useToast();
  const [filters, setFilters] = useState({ itemId: '', residentId: '', kind: '', from: monthStart(), to: todayIso(), fromCenter: false, page: 1 });
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  const moves = useFetch(() => stockApi.movements({ ...filters, pageSize: 30 }), [filters, version]);
  const covered = useFetch(() => stockApi.covered({ from: filters.from, to: filters.to }), [filters.from, filters.to, version]);
  const [busy, setBusy] = useState('');

  async function exportFile(kind) {
    setBusy(kind);
    try { toast(`Đã tải ${await stockApi.exportFile(kind, { from: filters.from, to: filters.to })}.`); }
    catch (err) { toast(errorMessage(err), 'error'); } finally { setBusy(''); }
  }

  const coveredTotal = (covered.data ?? []).reduce((s, r) => s + r.value, 0);

  return (
    <>
      <div className="card">
        <div className="section-header">
          <h2>Trung tâm đã cấp cho người cao tuổi</h2>
          <button className="btn btn-secondary" disabled={busy !== ''} onClick={() => exportFile('covered')}>{busy === 'covered' ? 'Đang tạo…' : 'Tải .xlsx'}</button>
        </div>
        <p className="muted small">Khi thuốc hoặc vật tư của gia đình hết, hệ thống lấy hàng chung của trung tâm và ghi lại ở đây để tính với gia đình. Tính theo đơn giá lúc nhập.</p>
        {covered.loading && !covered.data ? <Loading /> : covered.error ? <ErrorState message={covered.error.message} onRetry={covered.reload} /> : covered.data.length === 0 ? (
          <p className="muted">Không có trong khoảng ngày này.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Người cao tuổi</th><th>Thuốc / vật tư</th><th className="num">Số lượng</th><th className="num">Thành tiền</th><th>Khoảng</th></tr></thead>
              <tbody>
                {covered.data.map((r) => (
                  <tr key={`${r.residentId}-${r.itemId}`}>
                    <td>{r.residentName}<div className="muted small">{r.residentCode}</div></td>
                    <td>{r.item}</td>
                    <td className="num">{fmtQty(r.quantity)}</td>
                    <td className="num">{fmtMoney(r.value)}{r.unpriced && <div className="muted small">có lô chưa ghi giá</div>}</td>
                    <td className="small">{formatDate(r.firstAt)} – {formatDate(r.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={3}><strong>Tổng</strong></td><td className="num"><strong>{fmtMoney(coveredTotal)}</strong></td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="section-header">
          <h2>Lịch sử kho</h2>
          <div className="row-actions">
            <button className="btn btn-secondary" disabled={busy !== ''} onClick={() => exportFile('stock')}>{busy === 'stock' ? 'Đang tạo…' : 'Tải tồn kho .xlsx'}</button>
            <button className="btn btn-secondary" disabled={busy !== ''} onClick={() => exportFile('movements')}>{busy === 'movements' ? 'Đang tạo…' : 'Tải lịch sử .xlsx'}</button>
          </div>
        </div>
        <div className="history-filters">
          <SearchPicker label="Thuốc / vật tư" items={itemChoices(lists.items)} value={filters.itemId} onChange={(v) => set({ itemId: v })} placeholder="Tất cả" />
          <SearchPicker label="Người cao tuổi" items={residentChoices(lists.residents)} value={filters.residentId} onChange={(v) => set({ residentId: v })} placeholder="Tất cả" />
          <div className="field">
            <label htmlFor="mv-kind">Loại</label>
            <select id="mv-kind" className="input" value={filters.kind} onChange={(e) => set({ kind: e.target.value })}>
              <option value="">Tất cả</option>
              {Object.entries(MOVE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="mv-from">Từ</label><input id="mv-from" className="input" type="date" value={filters.from} max={filters.to} onChange={(e) => set({ from: e.target.value })} /></div>
          <div className="field"><label htmlFor="mv-to">Đến</label><input id="mv-to" className="input" type="date" value={filters.to} max={todayIso()} onChange={(e) => set({ to: e.target.value })} /></div>
          <label className="check"><input type="checkbox" checked={filters.fromCenter} onChange={(e) => set({ fromCenter: e.target.checked })} /> Chỉ trung tâm cấp</label>
        </div>
        {moves.loading && !moves.data ? <Loading /> : moves.error ? <ErrorState message={moves.error.message} onRetry={moves.reload} /> : moves.data.data.length === 0 ? (
          <EmptyState title="Không có thay đổi nào." message="Thử đổi khoảng ngày hoặc bộ lọc." />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Lúc</th><th>Loại</th><th>Thuốc / vật tư</th><th>Của / cho</th><th className="num">Số lượng</th><th>Người ghi</th><th>Ghi chú</th></tr></thead>
                <tbody>
                  {moves.data.data.map((m) => (
                    <tr key={m.id}>
                      <td className="small">{formatDate(m.createdAt, true)}</td>
                      <td>{MOVE[m.kind]}{m.fromCenter && <div><span className="center-tag">trung tâm cấp</span></div>}{m.reason === 'no_stock' && <div className="danger-text small">kho không có</div>}</td>
                      <td>{m.item}{m.lotNumber && <div className="muted small">Lô {m.lotNumber}</div>}</td>
                      <td>{m.residentName ?? <span className="muted">Dùng chung</span>}</td>
                      <td className={m.quantity < 0 ? 'num danger-text' : 'num'}>{m.quantity > 0 ? '+' : ''}{fmtQty(m.quantity)}</td>
                      <td className="small">{m.byName ?? 'Hệ thống'}</td>
                      <td className="small">{m.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination {...moves.data.meta} onChange={(page) => setFilters((f) => ({ ...f, page }))} />
          </>
        )}
      </div>
    </>
  );
}
