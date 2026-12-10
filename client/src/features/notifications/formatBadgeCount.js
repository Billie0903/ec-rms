/** The number on the bell: 1–9 as is, anything above as "9+", so the red dot stays small. */
export function formatBadgeCount(count) {
  return count > 9 ? '9+' : String(count);
}
