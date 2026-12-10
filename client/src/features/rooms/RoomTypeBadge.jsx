import { ROOM_TYPE } from '../../utils/labels.js';

/** Coloured label for a room type: VIP, Tiêu chuẩn, Chăm sóc đặc biệt. */
export default function RoomTypeBadge({ type }) {
  return <span className={`room-badge room-badge-${type}`}>{ROOM_TYPE[type] ?? type}</span>;
}
