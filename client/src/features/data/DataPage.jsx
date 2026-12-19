import { useState } from 'react';
import { dataApi } from '../../api/data.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { useToast } from '../../hooks/useToast.jsx';
import { Alert } from '../../components/StateViews.jsx';
import { errorMessage } from '../../utils/messages.js';
import { can } from '../../utils/permissions.js';
import './data.css';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const monthStart = () => `${today().slice(0, 8)}01`;

const EXPORTS = [
  { kind: 'residents', title: 'Danh sách người cao tuổi', text: 'Mọi hồ sơ: giường, điều dưỡng phụ trách, dị ứng, bệnh lý, chế độ ăn.' },
  { kind: 'medications', title: 'Thuốc đang dùng', text: 'Thuốc của người đang ở trung tâm, theo giường: liều, giờ dùng, người kê đơn.' },
  { kind: 'doses', title: 'Sổ cho uống thuốc', text: 'Từng liều trong khoảng ngày: đã cho uống, từ chối, bỏ lỡ hay chưa ghi, ai ghi. Tối đa 92 ngày.', ranged: true },
  { kind: 'vitals', title: 'Chỉ số sức khỏe', text: 'Huyết áp, mạch, nhiệt độ, SpO2, cân nặng, đường huyết trong khoảng ngày.', ranged: true },
  { kind: 'beds', title: 'Phòng và giường', text: 'Từng giường: trống, có người hay ngừng sử dụng, ai đang ở.' },
];

/** "Nhập / xuất Excel": exports for reports, and the first import of residents and medicines. */
export default function DataPage() {
  const { user } = useAuth();
  return (
    <section className="data-page">
      <div className="page-header"><h1>Nhập / xuất Excel</h1></div>
      <Alert type="info">
        Các tệp này có thông tin sức khỏe. Chỉ lưu trên máy của trung tâm, không gửi qua Zalo hay email cá nhân, và xóa khi không cần nữa.
        Mỗi lần xuất hoặc nhập đều được ghi vào nhật ký.
      </Alert>
      <ExportSection />
      {can(user, 'data.import') && <ImportSection />}
    </section>
  );
}

function ExportSection() {
  const toast = useToast();
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const [busy, setBusy] = useState('');

  async function run(item) {
    setBusy(item.kind);
    try {
      const name = await dataApi.exportFile(item.kind, item.ranged ? range : {});
      toast(`Đã tải ${name}.`);
    } catch (err) {
      toast(errorMessage(err, { VALIDATION_ERROR: 'Khoảng ngày quá dài (sổ thuốc tối đa 92 ngày, chỉ số tối đa 1 năm).' }), 'error');
    } finally { setBusy(''); }
  }

  return (
    <div className="card">
      <h2 className="h2">Xuất ra Excel</h2>
      <div className="data-range">
        <span className="muted small">Khoảng ngày cho sổ thuốc và chỉ số:</span>
        <label>Từ <input className="input" type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
        <label>Đến <input className="input" type="date" value={range.to} max={today()} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
      </div>
      <ul className="export-list">
        {EXPORTS.map((item) => (
          <li key={item.kind}>
            <div>
              <strong>{item.title}</strong>
              <p className="muted small">{item.text}</p>
            </div>
            <button className="btn btn-secondary" disabled={busy !== ''} onClick={() => run(item)}>{busy === item.kind ? 'Đang tạo…' : 'Tải .xlsx'}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ImportSection() {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [showAll, setShowAll] = useState(false);

  async function check(e) {
    e.preventDefault();
    if (!file) { setError('Hãy chọn tệp Excel (.xlsx) hoặc CSV.'); return; }
    setBusy(true); setError(''); setPreview(null); setDone(null);
    try {
      setPreview(await dataApi.preview(file));
    } catch (err) {
      setError(err.details?.[0]?.message && err.code === 'VALIDATION_ERROR' ? err.details[0].message : errorMessage(err));
    } finally { setBusy(false); }
  }

  async function confirm() {
    setBusy(true); setError('');
    try {
      setDone(await dataApi.commit(preview.token));
      setPreview(null); setFile(null);
      toast('Đã nhập dữ liệu.');
    } catch (err) {
      setError(err.code === 'GONE' ? 'Bản kiểm tra đã hết hạn (1 giờ). Hãy tải tệp lên lại.' : errorMessage(err));
    } finally { setBusy(false); }
  }

  async function template() {
    try { await dataApi.template(); } catch (err) { toast(errorMessage(err), 'error'); }
  }

  return (
    <div className="card">
      <h2 className="h2">Nhập từ Excel</h2>
      <p className="muted">Dùng để đưa hồ sơ có sẵn vào ứng dụng lần đầu: người cao tuổi (kèm giường), dị ứng, bệnh lý và thuốc.</p>
      <ol className="import-steps">
        <li>
          <strong>Tải tệp mẫu</strong> và điền vào. Trang <em>Hướng dẫn</em> trong tệp giải thích từng cột.
          <div><button className="btn btn-secondary" onClick={template}>Tải tệp mẫu</button></div>
        </li>
        <li>
          <strong>Tải tệp đã điền lên</strong> để kiểm tra. Chưa có gì được lưu ở bước này.
          <form className="import-upload" onSubmit={check} noValidate>
            <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => { setFile(e.target.files[0] ?? null); setPreview(null); setError(''); }} />
            <button className="btn btn-primary" disabled={busy || !file}>{busy && !preview ? 'Đang kiểm tra…' : 'Kiểm tra tệp'}</button>
          </form>
        </li>
        <li><strong>Xác nhận</strong> để lưu. Nếu còn dòng lỗi, ứng dụng không lưu gì cả: sửa trong Excel rồi tải lên lại.</li>
      </ol>

      <Alert>{error}</Alert>
      {done && (
        <Alert type="success">
          Đã nhập {done.residents} người cao tuổi ({done.placements} được xếp giường), {done.allergies} dị ứng, {done.conditions} bệnh lý và {done.medications} thuốc.
        </Alert>
      )}

      {preview && (
        <div className="import-preview">
          <h3>Kết quả kiểm tra: {preview.fileName}</h3>
          {preview.errors.map((m) => <Alert key={m}>{m}</Alert>)}
          {preview.sheets.length > 0 && (
            <label className="checkbox small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Hiện cả các dòng không có vấn đề</label>
          )}
          {preview.sheets.map((s) => <SheetResult key={s.kind} sheet={s} showAll={showAll} />)}
          <div className="import-actions">
            {preview.canImport ? (
              <>
                <span>Sẵn sàng lưu <strong>{preview.toSave}</strong> dòng.</span>
                <button className="btn btn-primary" disabled={busy} onClick={confirm}>{busy ? 'Đang lưu…' : 'Xác nhận nhập'}</button>
              </>
            ) : (
              <span className="danger">
                {preview.errorRows > 0 ? `Còn ${preview.errorRows} dòng lỗi. Sửa trong Excel rồi tải lên lại.` : preview.toSave === 0 && !preview.errors.length ? 'Không có dòng mới nào để lưu.' : 'Chưa thể nhập tệp này.'}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const COLUMNS = {
  residents: [['code', 'Mã tạm'], ['fullName', 'Họ và tên'], ['dateOfBirth', 'Ngày sinh'], ['bed', 'Giường']],
  allergies: [['resident', 'Mã'], ['residentName', 'Người cao tuổi'], ['allergen', 'Chất gây dị ứng'], ['type', 'Loại']],
  conditions: [['resident', 'Mã'], ['residentName', 'Người cao tuổi'], ['name', 'Tên bệnh'], ['sinceDate', 'Từ ngày']],
  medications: [['resident', 'Mã'], ['residentName', 'Người cao tuổi'], ['name', 'Thuốc'], ['dosage', 'Liều'], ['timesOfDay', 'Giờ']],
};
const STATUS = { ok: 'Sẽ lưu', error: 'Lỗi', skip: 'Bỏ qua' };

function SheetResult({ sheet, showAll }) {
  const rows = showAll ? sheet.rows : sheet.rows.filter((r) => r.status !== 'ok' || r.warnings.length);
  const cols = COLUMNS[sheet.kind];
  return (
    <div className="import-sheet">
      <h4>
        {sheet.title}
        <span className="muted small"> · {sheet.counts.ok} sẽ lưu{sheet.counts.skip ? ` · ${sheet.counts.skip} bỏ qua` : ''}{sheet.counts.error ? ` · ` : ''}</span>
        {sheet.counts.error > 0 && <span className="danger small">{sheet.counts.error} lỗi</span>}
      </h4>
      {rows.length === 0 ? <p className="muted small">Mọi dòng đều hợp lệ.</p> : (
        <div className="table-scroll">
          <table className="table import-table">
            <thead><tr><th>Dòng</th>{cols.map(([, label]) => <th key={label}>{label}</th>)}<th>Kết quả</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.row} className={`import-${r.status}`}>
                  <td>{r.row}</td>
                  {cols.map(([key]) => <td key={key}>{fmt(r.values[key])}</td>)}
                  <td>
                    <strong>{STATUS[r.status]}</strong>
                    {[...r.errors, ...r.warnings].map((m) => <div key={m} className="small">{m}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const fmt = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
};
