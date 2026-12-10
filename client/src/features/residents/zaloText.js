/**
 * The text staff paste into Zalo for a notification: the title only, never the
 * details, because a phone's lock screen shows message previews.
 */
export function zaloText(n, appOrigin) {
  const end = n.kind === 'urgent'
    ? 'Vui lòng gọi lại trung tâm sớm nhất có thể.'
    : `Vui lòng đăng nhập để xem chi tiết: ${appOrigin}/notifications`;
  return `[Trung tâm] ${n.title}. ${end}`;
}
