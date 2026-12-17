/**
 * Pure helpers for "Phân công điều dưỡng": filter the residents the Head nurse
 * sees, then group them by room (in walking order) or by nurse.
 */

/** Lower case without Vietnamese accents, so "binh" finds "Bình". */
export function fold(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}

/** q = search, loc = "khu|tầng" ("-" when unknown), nurse = id or "none", flag = hospital / fall_high / fall_medium. */
export const EMPTY_FILTERS = { q: '', loc: '', nurse: '', flag: '' };

const locKey = (zone, floor) => `${zone ?? '-'}|${floor ?? '-'}`;

export function locLabel(key) {
  const [zone, floor] = key.split('|');
  if (zone === '-' && floor === '-') return 'Chưa rõ khu và tầng';
  return `${zone === '-' ? 'Chưa rõ khu' : `Khu ${zone}`} · ${floor === '-' ? 'chưa rõ tầng' : `Tầng ${floor}`}`;
}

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
  if (f.loc && (!row.roomId || locKey(row.zone, row.floor) !== f.loc)) return false;
  if (f.nurse === 'none' && row.primaryNurseId) return false;
  if (f.nurse && f.nurse !== 'none' && String(row.primaryNurseId) !== f.nurse) return false;
  if (f.flag === 'hospital' && row.status !== 'hospital') return false;
  if (f.flag === 'fall_high' && row.fallRisk !== 'high') return false;
  if (f.flag === 'fall_medium' && !['medium', 'high'].includes(row.fallRisk)) return false;
  return true;
}

/** Rows grouped by room, in the server's order (khu, tầng, mã phòng); residents without a bed last. */
export function groupByRoom(rows) {
  const groups = [];
  for (const row of rows) {
    const key = row.roomId ?? 'none';
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, title: row.roomId ? `Phòng ${row.roomCode}` : 'Chưa xếp giường', sub: row.roomId ? locLabel(locKey(row.zone, row.floor)) : '', rows: [] };
      groups.push(g);
    }
    g.rows.push(row);
  }
  const noBed = groups.findIndex((g) => g.key === 'none');
  if (noBed >= 0) groups.push(...groups.splice(noBed, 1));
  return groups;
}

/** Rows grouped by nurse: unassigned first, then nurses in the given order (even those with nobody). */
export function groupByNurse(rows, nurses) {
  const un = rows.filter((r) => !r.primaryNurseId);
  const groups = un.length ? [{ key: 'none', title: 'Chưa phân công', sub: '', rows: un, unassigned: true }] : [];
  for (const n of nurses) {
    groups.push({ key: n.id, nurse: n, title: n.fullName, sub: '', rows: rows.filter((r) => r.primaryNurseId === n.id) });
  }
  return groups;
}

/** Location choices ("A|1" …) from the rooms that have residents, sorted by khu then tầng. */
export function locationOptions(rows) {
  const keys = [...new Set(rows.filter((r) => r.roomId).map((r) => locKey(r.zone, r.floor)))];
  return keys.sort((a, b) => {
    const [za, fa] = a.split('|'); const [zb, fb] = b.split('|');
    return (za === '-') - (zb === '-') || za.localeCompare(zb) || (fa === '-') - (fb === '-') || Number(fa) - Number(fb);
  });
}
