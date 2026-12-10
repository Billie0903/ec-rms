/** Shows a stored number "0912345678" as "0912 345 678". Anything else is shown unchanged. */
export function formatPhone(phone) {
  if (!phone) return '—';
  return /^0\d{9}$/.test(phone) ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}` : phone;
}
