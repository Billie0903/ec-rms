import { formatDate } from '../../utils/labels.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/**
 * "Vừa xong", "5 phút trước", "3 giờ trước", "Hôm qua 08:15", or the full date for older ones.
 * value is what the API sends, e.g. "2026-12-10 15:56:29" (the center's time).
 */
export function timeAgo(value, now = new Date()) {
  if (!value) return '—';
  const then = new Date(String(value).replace(' ', 'T'));
  const diff = now - then;
  if (Number.isNaN(diff)) return formatDate(value, true);
  if (diff < MINUTE) return 'Vừa xong';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} phút trước`;
  if (diff < 24 * HOUR && then.getDate() === now.getDate()) return `${Math.floor(diff / HOUR)} giờ trước`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (then.toDateString() === yesterday.toDateString()) return `Hôm qua ${String(value).slice(11, 16)}`;
  return formatDate(value, true);
}
