import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { stockApi } from '../../api/stock.js';
import { can } from '../../utils/permissions.js';
import { IssueModal, ReceiveModal, useStockLists } from './StockForms.jsx';
import { OverviewTab } from './OverviewTab.jsx';
import { RestockTab } from './RestockTab.jsx';
import { HistoryTab } from './HistoryTab.jsx';
import { CatalogTab } from './CatalogTab.jsx';
import { MatchTab } from './MatchTab.jsx';
import { StockSettingsModal } from './StockSettingsModal.jsx';
import './stock.css';

/**
 * "Kho thuốc & vật tư": what is left for each resident and in the center's own stock,
 * what needs restocking (and who must phone the family), and the full history.
 */
export default function StockPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const lists = useStockLists();
  const counts = useFetch(() => stockApi.counts(), []);
  const [modal, setModal] = useState(null); // { kind: 'receive' | 'issue' | 'settings', preset }
  const [version, setVersion] = useState(0);
  const manage = can(user, 'stock.manage');

  const tabs = [
    { key: 'overview', label: 'Tồn kho' },
    { key: 'restock', label: 'Cần bổ sung', badge: counts.data ? counts.data.low + counts.data.expiring : 0 },
    { key: 'history', label: 'Lịch sử & báo cáo' },
    manage && { key: 'catalog', label: 'Danh mục' },
    manage && { key: 'match', label: 'Ghép thuốc với kho' },
  ].filter(Boolean);
  const tab = tabs.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'overview';

  const changed = () => { setVersion((v) => v + 1); counts.reload(); };
  const open = (kind, preset = null) => setModal({ kind, preset });
  const shared = { lists, version, onChanged: changed, onReceive: (p) => open('receive', p), onIssue: (p) => open('issue', p) };

  return (
    <section className="stock-page">
      <div className="page-header">
        <h1>Kho thuốc & vật tư</h1>
        <div className="row-actions">
          {can(user, 'rooms.manage') && <button className="btn btn-secondary" onClick={() => open('settings')}>Cài đặt</button>}
          {can(user, 'stock.issue') && <button className="btn btn-secondary" onClick={() => open('issue')}>Xuất vật tư</button>}
          {can(user, 'stock.receive') && <button className="btn btn-primary" onClick={() => open('receive')}>+ Nhận hàng</button>}
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'tab active' : 'tab'}
            onClick={() => setParams(t.key === 'overview' ? {} : { tab: t.key }, { replace: true })}>
            {t.label}{t.badge > 0 && <span className="count-pill">{t.badge}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'overview' && <OverviewTab {...shared} />}
        {tab === 'restock' && <RestockTab {...shared} />}
        {tab === 'history' && <HistoryTab {...shared} />}
        {tab === 'catalog' && <CatalogTab onChanged={() => { lists.reload(); changed(); }} />}
        {tab === 'match' && <MatchTab onChanged={changed} />}
      </div>

      <ReceiveModal open={modal?.kind === 'receive'} preset={modal?.preset} lists={lists} onClose={() => setModal(null)} onSaved={changed} />
      <IssueModal open={modal?.kind === 'issue'} preset={modal?.preset} lists={lists} onClose={() => setModal(null)} onSaved={changed} />
      <StockSettingsModal open={modal?.kind === 'settings'} onClose={() => setModal(null)} onSaved={changed} />
    </section>
  );
}
