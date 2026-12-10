/** Colour key for the room map: what each bed colour means. */
const ITEMS = [
  { state: 'free', label: 'Giường trống' },
  { state: 'occupied', label: 'Có người ở' },
  { state: 'out', label: 'Ngừng sử dụng' },
];

export default function RoomLegend() {
  return (
    <ul className="room-legend" aria-label="Chú thích màu">
      {ITEMS.map((item) => (
        <li key={item.state}>
          <span className={`room-legend-swatch bed-${item.state}`} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
