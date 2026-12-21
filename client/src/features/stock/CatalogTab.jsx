import { useMemo, useState } from 'react';
import { stockApi } from '../../api/stock.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useInlineForm } from '../../hooks/useInlineForm.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/StateViews.jsx';
import { fold } from '../../utils/fold.js';
import { KIND, fmtQty } from './stockLabels.js';

const BLANK_CATEGORY = { name: '', kind: 'medicine' };
const BLANK_ITEM = { categoryId: '', name: '', strength: '', form: '', unit: '', countPerDose: true, minQuantity: '', note: '', active: true };

function validateCategory(f) {
  const e = {};
  if (f.name.trim().length < 2) e.name = 'Tên nhóm ít nhất 2 ký tự.';
  return e;
}

function validateItem(f) {
  const e = {};
  if (!f.categoryId) e.categoryId = 'Chọn nhóm.';
  if (f.name.trim().length < 2) e.name = 'Tên ít nhất 2 ký tự.';
  if (!f.unit.trim()) e.unit = 'Nhập đơn vị đếm (viên, gói, ml, miếng…).';
  if (f.minQuantity !== '' && !(Number(f.minQuantity) >= 0)) e.minQuantity = 'Số không hợp lệ.';
  return e;
}

/** Show the server's "already exists" answer in Vietnamese. */
async function vi(call) {
  try { return await call(); } catch (err) {
    if (err.code === 'CONFLICT') err.message = /no longer/.test(err.message) ? 'Mặt hàng này đã ngừng dùng.' : 'Tên này đã có trong danh mục.';
    throw err;
  }
}

/** "Danh mục": the pharmacist's list of groups and items (medicines and supplies). */
export function CatalogTab({ onChanged }) {
  const toast = useToast();
  const cats = useFetch(() => stockApi.categories(), []);
  const items = useFetch(() => stockApi.items(true), []);
  const catForm = useInlineForm(BLANK_CATEGORY, validateCategory);
  const itemForm = useInlineForm(BLANK_ITEM, validateItem);
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('');

  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return (items.data ?? []).filter((i) => (!catFilter || String(i.categoryId) === catFilter)
      && words.every((w) => fold(`${i.label} ${i.categoryName} ${i.form ?? ''}`).includes(w)));
  }, [items.data, q, catFilter]);

  if ((cats.loading && !cats.data) || (items.loading && !items.data)) return <Loading />;
  if (cats.error || items.error) return <ErrorState message={(cats.error || items.error).message} onRetry={() => { cats.reload(); items.reload(); }} />;

  const saved = (msg) => { toast(msg); cats.reload(); items.reload(); onChanged(); };
  const catOptions = cats.data.map((c) => ({ value: String(c.id), label: `${c.name} (${KIND[c.kind].toLowerCase()})` }));

  return (
    <div className="catalog">
      <div className="card">
        <div className="section-header">
          <h2>Nhóm</h2>
          <button className="btn btn-secondary" onClick={() => catForm.open()}>+ Thêm nhóm</button>
        </div>
        {cats.data.length === 0 ? <p className="muted">Chưa có nhóm nào. Ví dụ: “Tim mạch – huyết áp”, “Tiểu đường”, “Bỉm / tã”, “Vật tư y tế”.</p> : (
          <ul className="chip-list">
            {cats.data.map((c) => (
              <li key={c.id}>
                <button className={catFilter === String(c.id) ? 'chip active' : 'chip'} onClick={() => setCatFilter(catFilter === String(c.id) ? '' : String(c.id))}>
                  {c.name} <span className="muted">· {c.items}</span>
                </button>
                <button className="btn btn-link small" aria-label={`Sửa nhóm ${c.name}`} onClick={() => catForm.open(c, (x) => ({ name: x.name, kind: x.kind }))}>Sửa</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <div className="section-header">
          <h2>Thuốc và vật tư</h2>
          <button className="btn btn-primary" disabled={!cats.data.length} onClick={() => itemForm.open()}>+ Thêm mặt hàng</button>
        </div>
        <input className="input search" type="search" placeholder="Tìm trong danh mục…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm trong danh mục" />
        {shown.length === 0 ? <EmptyState title={items.data.length ? 'Không có mặt hàng nào khớp.' : 'Chưa có mặt hàng nào.'} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Tên</th><th>Nhóm</th><th>Đơn vị</th><th className="num">Tối thiểu (hàng chung)</th><th /></tr></thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.id} className={i.active ? undefined : 'row-muted'}>
                    <td><strong>{i.name}</strong>{i.strength && ` ${i.strength}`}{i.form && <span className="muted"> · {i.form}</span>}{!i.active && <span className="pill">Ngừng dùng</span>}
                      {i.note && <div className="muted small">{i.note}</div>}</td>
                    <td>{i.categoryName}<div className="muted small">{KIND[i.kind]}</div></td>
                    <td>{i.unit}{!i.countPerDose && <div className="muted small">không trừ theo liều</div>}</td>
                    <td className="num">{i.minQuantity != null ? fmtQty(i.minQuantity, i.unit) : '—'}</td>
                    <td><button className="btn btn-link" onClick={() => itemForm.open(i, (x) => ({ ...BLANK_ITEM, ...x, categoryId: String(x.categoryId), strength: x.strength ?? '', form: x.form ?? '', minQuantity: x.minQuantity ?? '', note: x.note ?? '' }))}>Sửa</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={catForm.editing !== null} onClose={catForm.close} title={catForm.editing === 'new' ? 'Thêm nhóm' : 'Sửa nhóm'}>
        <form noValidate onSubmit={(e) => catForm.submit(e, async (f, id) => {
          await vi(() => (id === 'new' ? stockApi.createCategory(f) : stockApi.updateCategory(id, f)));
          saved('Đã lưu nhóm.');
        })}>
          <Alert>{catForm.formError}</Alert>
          <FormField label="Tên nhóm" required {...catForm.field('name')} />
          <FormField as="select" label="Loại" options={[{ value: 'medicine', label: 'Thuốc (trừ theo liều cho uống)' }, { value: 'supply', label: 'Vật tư (bỉm, găng, băng gạc…)' }]} {...catForm.field('kind')} />
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={catForm.close}>Hủy</button>
            <button className="btn btn-primary" disabled={catForm.busy}>{catForm.busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={itemForm.editing !== null} onClose={itemForm.close} title={itemForm.editing === 'new' ? 'Thêm mặt hàng' : 'Sửa mặt hàng'} className="modal-wide">
        <form noValidate onSubmit={(e) => itemForm.submit(e, async (f, id) => {
          const body = { ...f, categoryId: Number(f.categoryId) };
          await vi(() => (id === 'new' ? stockApi.createItem(body) : stockApi.updateItem(id, body)));
          saved('Đã lưu mặt hàng.');
        })}>
          <Alert>{itemForm.formError}</Alert>
          <div className="grid-2">
            <FormField as="select" label="Nhóm" required placeholder="Chọn…" options={catOptions} {...itemForm.field('categoryId')} />
            <FormField label="Tên" required placeholder="Ví dụ: Metformin, Bỉm người lớn size L" {...itemForm.field('name')} />
            <FormField label="Hàm lượng" placeholder="Ví dụ: 500mg" {...itemForm.field('strength')} />
            <FormField label="Dạng" placeholder="Viên nén, siro, ống tiêm…" {...itemForm.field('form')} />
            <FormField label="Đơn vị đếm" required placeholder="viên, gói, ml, miếng…" hint="Đơn vị trừ kho mỗi lần dùng." {...itemForm.field('unit')} />
            <FormField label="Mức tối thiểu của hàng chung" type="number" min="0" step="any" hint="Dưới mức này sẽ báo cần mua thêm. Bỏ trống nếu không theo dõi." {...itemForm.field('minQuantity')} />
          </div>
          <label className="check"><input type="checkbox" name="countPerDose" checked={itemForm.form.countPerDose} onChange={itemForm.field('countPerDose').onChange} /> Trừ kho mỗi liều cho uống (bỏ chọn cho thuốc bôi, chai siro dùng dần)</label>
          <FormField as="textarea" label="Ghi chú" {...itemForm.field('note')} />
          {itemForm.editing !== 'new' && <label className="check"><input type="checkbox" name="active" checked={itemForm.form.active} onChange={itemForm.field('active').onChange} /> Đang dùng (bỏ chọn để ẩn khỏi danh sách nhận hàng)</label>}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={itemForm.close}>Hủy</button>
            <button className="btn btn-primary" disabled={itemForm.busy}>{itemForm.busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
