// Calendar-date helpers. @db.Date columns are read/written as UTC-midnight Date objects,
// so all day arithmetic here is done in UTC to avoid timezone drift.

const DAY_MS = 86_400_000;

/** 'YYYY-MM-DD' -> Date at UTC midnight. */
export function toDate(iso: string): Date {
  const d = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  return d;
}

export const toDateOrNull = (iso: string | null | undefined) => (iso ? toDate(iso) : null);
export const toDateOrUndefined = (iso: string | null | undefined) => (iso ? toDate(iso) : undefined);

/** Date -> 'YYYY-MM-DD' (UTC). */
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Today's date in the school's local calendar (Europe/London). */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
}

export const addDays = (iso: string, days: number) => isoDay(new Date(toDate(iso).getTime() + days * DAY_MS));

/** ISO weekday for a 'YYYY-MM-DD': 1 = Monday … 7 = Sunday. */
export function isoWeekday(iso: string): number {
  const dow = toDate(iso).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** Every date from start to end inclusive. */
export function eachDay(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  for (let t = toDate(startIso).getTime(), end = toDate(endIso).getTime(); t <= end; t += DAY_MS) {
    out.push(isoDay(new Date(t)));
  }
  return out;
}

/** Monday of the week containing the date. */
export const startOfWeek = (iso: string) => addDays(iso, 1 - isoWeekday(iso));
