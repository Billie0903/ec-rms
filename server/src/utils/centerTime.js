import { env } from '../config/env.js';

/** Today's date at the center (YYYY-MM-DD), whatever time zone the server runs in. */
export function centerToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.centerTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The day before a YYYY-MM-DD date. */
export function dayBefore(date) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
