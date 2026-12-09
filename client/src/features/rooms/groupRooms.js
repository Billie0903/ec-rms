/** Group open rooms by zone, then floor: [{ key, title, rooms }] */
export function groupRooms(rooms) {
  const groups = new Map();
  for (const room of rooms) {
    const key = `${room.zone ?? '~'}|${room.floor ?? '~'}`;
    if (!groups.has(key)) {
      const zone = room.zone ? `Khu ${room.zone}` : 'Chưa rõ khu';
      const floor = room.floor != null ? `Tầng ${room.floor}` : 'chưa rõ tầng';
      groups.set(key, { key, title: `${zone} · ${floor}`, rooms: [] });
    }
    groups.get(key).rooms.push(room);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
