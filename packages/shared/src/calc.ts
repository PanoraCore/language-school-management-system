// Pure business calculations shared by the API (source of truth) and the web app (live previews).
import type { AttendanceStatus, InvoiceStatus } from './enums';

export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineLike {
  quantity: number;
  unitPrice: number;
  vatRate: number;
}

export interface LineTotals {
  net: number;
  vat: number;
  total: number;
}

export function lineTotals(line: LineLike): LineTotals {
  const net = roundMoney(line.quantity * line.unitPrice);
  const vat = roundMoney((net * line.vatRate) / 100);
  return { net, vat, total: roundMoney(net + vat) };
}

export function invoiceTotals(lines: LineLike[]) {
  const computed = lines.map(lineTotals);
  const subtotal = roundMoney(computed.reduce((s, l) => s + l.net, 0));
  const vatTotal = roundMoney(computed.reduce((s, l) => s + l.vat, 0));
  return { lines: computed, subtotal, vatTotal, total: roundMoney(subtotal + vatTotal) };
}

/**
 * Derives an invoice's status from what has been paid.
 * DRAFT and VOID are manual states and never change here.
 * Precedence: PAID > OVERDUE (due date passed with a balance) > PARTIALLY_PAID > ISSUED.
 */
export function deriveInvoiceStatus(args: {
  current: InvoiceStatus;
  total: number;
  paid: number;
  dueDate: string | null; // YYYY-MM-DD
  today: string; // YYYY-MM-DD
}): InvoiceStatus {
  const { current, total, paid, dueDate, today } = args;
  if (current === 'DRAFT' || current === 'VOID') return current;
  if (roundMoney(paid) >= roundMoney(total)) return 'PAID';
  if (dueDate && dueDate < today) return 'OVERDUE';
  if (paid > 0) return 'PARTIALLY_PAID';
  return 'ISSUED';
}

/**
 * Attendance rate as a percentage (1 decimal place).
 * PRESENT and LATE count as attended. EXCUSED absences are left out of the denominator
 * so authorised absence doesn't lower a student's rate. Returns null when nothing is countable.
 */
export function attendanceRate(statuses: AttendanceStatus[]): number | null {
  const countable = statuses.filter((s) => s !== 'EXCUSED');
  if (countable.length === 0) return null;
  const attended = countable.filter((s) => s === 'PRESENT' || s === 'LATE').length;
  return Math.round((attended / countable.length) * 1000) / 10;
}

export interface WeightedScore {
  score: number;
  maxScore: number;
  weight: number; // percentage weight of the assessment
}

/**
 * Weighted course average as a percentage (1 decimal place).
 * If all weights are 0 the assessments count equally. Returns null with no scores.
 */
export function weightedAverage(items: WeightedScore[]): number | null {
  const valid = items.filter((i) => i.maxScore > 0);
  if (valid.length === 0) return null;
  const totalWeight = valid.reduce((s, i) => s + i.weight, 0);
  const pct = (i: WeightedScore) => (i.score / i.maxScore) * 100;
  const avg =
    totalWeight > 0
      ? valid.reduce((s, i) => s + pct(i) * i.weight, 0) / totalWeight
      : valid.reduce((s, i) => s + pct(i), 0) / valid.length;
  return Math.round(avg * 10) / 10;
}

export const isLate = (submittedAt: Date, dueAt: Date) => submittedAt.getTime() > dueAt.getTime();

/** Inclusive date-range overlap for 'YYYY-MM-DD' strings or Dates. */
export function dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** Half-open time overlap for 'HH:MM' strings: 09:00–10:00 and 10:00–11:00 do not overlap. */
export function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** 'STU', 7 -> 'STU-0007' */
export const formatReference = (prefix: string, n: number, pad = 4) => `${prefix}${String(n).padStart(pad, '0')}`;

/** Formats a number as GBP. */
export const formatGBP = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
