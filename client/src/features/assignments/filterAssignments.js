/**
 * Pure helpers for "Phân công điều dưỡng": filter the residents the Head nurse
 * sees, then group them by building block (khu) and floor so rooms appear in
 * the order you walk them.
 */

/** Lower case without Vietnamese accents, so "binh" finds "Bình". */
export function fold(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}

export const EMPTY_FILTERS = { q: '', zone: '', floor: '', nurse: '', status: '', fallRisk: '' };

/** One flat row per resident, carrying its room details. */
export function flatten(rooms) {
  return rooms.flatMap((room) => room.residents.map((r) => ({
    ...r, roomId: room.roomId, roomCode: room.roomCode, roomType: room.roomType, floor: room.floor ?? null, zone: room.zone ?? null,
  })));
}

export function matches(row, f) {
  if (f.q) {
    const q = fold(f.q);
    if (![row.fullName, row.roomCode, row.bedCode].some((v) => fold(v).includes(q))) return false;
  }
  if (f.zone && (f.zone === 'none' ? row.zone : row.zone !== f.zone)) return false;
  if (f.floor && String(row.floor ?? 'none') !== f.floor) return false;
  if (f.nurse === 'none' && row.primaryNurseId) return false;
  if (f.nurse && f.nurse !== 'none' && String(row.primaryNurseId) !== f.nurse) return false;
  if (f.status && row.status !== f.status) return false;
  if (f.fallRisk && row.fallRisk !== f.fallRisk) return false;
  return true;
}

function sectionTitle(zone, floor) {
  if (!zone && floor == null) return 'Chưa rõ khu và tầng';
  return `${zone ? `Khu ${zone}` : 'Chưa rõ khu'} · ${floor == null ? 'chưa rõ tầng' : `Tầng ${floor}`}`;
}

/**
 * Filtered residents grouped as sections (khu + tầng) → rooms → residents.
 * Rooms keep the server's order (khu, tầng, mã phòng); residents with no bed go last.
 */
export function groupRows(rows) {
  const sections = [];
  for (const row of rows) {
    const sectionKey = row.roomId ? `${row.zone ?? '-'}|${row.floor ?? '-'}` : 'nobed';
    let section = sections.find((s) => s.key === sectionKey);
    if (!section) {
      section = { key: sectionKey, title: row.roomId ? sectionTitle(row.zone, row.floor) : 'Chưa xếp giường', rooms: [] };
      sections.push(section);
    }
    const roomKey = row.roomId ?? 'none';
    let room = section.rooms.find((r) => r.key === roomKey);
    if (!room) {
      room = { key: roomKey, roomId: row.roomId, roomCode: row.roomCode, roomType: row.roomType, residents: [] };
      section.rooms.push(room);
    }
    room.residents.push(row);
  }
  const noBed = sections.findIndex((s) => s.key === 'nobed');
  if (noBed >= 0) sections.push(...sections.splice(noBed, 1));
  return sections;
}

/** Choices for the khu and tầng dropdowns, from the rooms that have residents. */
export function locationOptions(rows) {
  const zones = [...new Set(rows.filter((r) => r.roomId).map((r) => r.zone ?? 'none'))];
  const floors = [...new Set(rows.filter((r) => r.roomId).map((r) => String(r.floor ?? 'none')))]
    .sort((a, b) => (a === 'none') - (b === 'none') || Number(a) - Number(b));
  return { zones, floors };
}

/** "Vũ Quốc Khánh ×2, Chưa phân công ×1": who looks after a room now. */
export function roomCoverage(residents, nurseName) {
  const counts = new Map();
  for (const r of residents) {
    const name = r.primaryNurseId ? nurseName(r.primaryNurseId) ?? '?' : 'Chưa phân công';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, n]) => ({ name, n, unassigned: name === 'Chưa phân công' }));
}
