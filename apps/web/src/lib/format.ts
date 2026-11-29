import { enumLabel, formatGBP } from '@lsms/shared';

export { enumLabel, formatGBP as money };

const toDate = (d: string | Date) => (typeof d === 'string' && d.length === 10 ? new Date(`${d}T00:00:00Z`) : new Date(d));

/** '29 Sep 2026' — calendar dates are shown in UTC so a date never shifts by a day. */
export function formatDate(d: string | Date | null | undefined, opts: { weekday?: boolean } = {}) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
    ...(opts.weekday && { weekday: 'short' }),
  }).format(toDate(d));
}

/** '29 Sep 2026, 14:30' in the school's timezone. */
export function formatDateTime(d: string | Date | null | undefined) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/London',
  }).format(new Date(d));
}

/** '14:30' in the school's timezone. */
export function formatTime(d: string | Date) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(
    new Date(d),
  );
}

export const fullName = (u?: { firstName: string; lastName: string } | null) => (u ? `${u.firstName} ${u.lastName}` : '—');

export const initials = (u?: { firstName: string; lastName: string } | null) =>
  u ? `${u.firstName.charAt(0)}${u.lastName.charAt(0)}`.toUpperCase() : '?';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const dayName = (isoDay: number, short = false) => {
  const name = DAY_NAMES[isoDay - 1] ?? '';
  return short ? name.slice(0, 3) : name;
};

export const percent = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n}%`);

export const fileSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

// ─── Calendar-date arithmetic on 'YYYY-MM-DD' strings (UTC, so no DST surprises) ───

/** Today's date in the school's calendar (Europe/London). */
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const isoWeekday = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};
export const startOfWeek = (iso: string) => addDays(iso, 1 - isoWeekday(iso));
export const startOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`;
export const endOfMonth = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
export const isoDateOf = (d: string | Date) => (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10));
