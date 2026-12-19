import {
  ALLERGY_TYPE, DOSE_STATUS, NOTE_CATEGORY, ROUTE, SCHEDULE_TYPE, SEVERITY, formatDate,
} from '../../utils/labels.js';

const TITLES = {
  'dose.correct': 'Sửa liều thuốc đã ghi',
  'medication.create': 'Thêm thuốc',
  'medication.update': 'Sửa thuốc',
  'medication.stop': 'Ngừng thuốc',
  'allergy.create': 'Thêm dị ứng',
  'allergy.update': 'Sửa dị ứng',
  'allergy.delete': 'Xóa dị ứng',
  'condition.update': 'Sửa bệnh lý',
  'condition.delete': 'Xóa bệnh lý',
  'care_note.update': 'Sửa ghi chú',
  'care_note.delete': 'Xóa ghi chú',
  'schedule.update': 'Sửa lịch',
  'schedule.delete': 'Xóa lịch',
};

const yesNo = (v) => (v ? 'Có' : 'Không');
const date = (v) => (v ? formatDate(v) : '—');
const dateTime = (v) => (v ? formatDate(v, true) : '—');

/** Field label and how to show its value. Fields not listed here are not shown. */
const FIELDS = {
  status: ['Kết quả', (v) => DOSE_STATUS[v] ?? v],
  medicine: ['Thuốc'],
  scheduledFor: ['Liều', dateTime],
  name: ['Tên'],
  dosage: ['Liều lượng'],
  route: ['Đường dùng', (v) => ROUTE[v] ?? v],
  timesOfDay: ['Giờ dùng', (v) => (Array.isArray(v) ? v.join(', ') : v)],
  instructions: ['Hướng dẫn'],
  startDate: ['Bắt đầu', date],
  endDate: ['Kết thúc', date],
  prescribedBy: ['Người kê đơn'],
  active: ['Đang dùng', yesNo],
  allergen: ['Chất gây dị ứng'],
  type: ['Loại', (v) => ALLERGY_TYPE[v] ?? SCHEDULE_TYPE[v] ?? v],
  reaction: ['Phản ứng'],
  severity: ['Mức độ', (v) => SEVERITY[v] ?? v],
  sinceDate: ['Từ ngày', date],
  category: ['Loại ghi chú', (v) => NOTE_CATEGORY[v] ?? v],
  note: ['Nội dung'],
  notes: ['Ghi chú'],
  visibleToFamily: ['Gia đình xem được', yesNo],
  title: ['Tiêu đề'],
  startAt: ['Bắt đầu', dateTime],
  endAt: ['Kết thúc', dateTime],
  location: ['Địa điểm'],
};

const show = (key, value) => {
  if (value === null || value === undefined || value === '') return '—';
  const format = FIELDS[key][1];
  return format ? format(value) : String(value);
};

/**
 * A change from the audit log as { title, rows: [{ label, before?, after? }] }.
 * Edits list only the fields that changed; deletions list what was removed.
 */
export function describeChange(item) {
  const before = item.before ?? {};
  const after = item.after ?? {};
  const title = TITLES[item.action] ?? item.action;
  const rows = [];

  if (item.action === 'dose.correct') {
    if (after.medicine) rows.push({ label: 'Thuốc', after: `${after.medicine}, liều ${dateTime(after.scheduledFor)}` });
    rows.push({ label: 'Kết quả', before: show('status', before.status), after: show('status', after.status) });
    if (before.note || after.note) rows.push({ label: 'Lý do', before: show('note', before.note), after: show('note', after.note) });
    return { title, rows };
  }
  if (!item.before && !item.after) return { title, rows };

  const keys = Object.keys(FIELDS).filter((k) => k in before || k in after);
  for (const key of keys) {
    const [label] = FIELDS[key];
    if (!item.before) continue; // created: the record itself has the details
    if (!item.after) { rows.push({ label, before: show(key, before[key]) }); continue; }
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) rows.push({ label, before: show(key, before[key]), after: show(key, after[key]) });
  }
  return { title, rows };
}
