// The center's clock, so "overdue" is right even on a laptop set to another time zone.
const CENTER_TZ = 'Asia/Ho_Chi_Minh';

/** Minutes since midnight at the center, now. */
export function centerMinutesNow(now = new Date()) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: CENTER_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':');
  return Number(h) * 60 + Number(m);
}

const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** A dose is late when nothing is recorded 60 minutes after its time (or the day has passed). */
export function isLate(dose, date, today, nowMinutes) {
  if (dose.record) return false;
  if (date < today) return true;
  return date === today && nowMinutes > minutes(dose.time) + 60;
}
