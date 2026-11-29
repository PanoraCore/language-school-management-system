import { describe, expect, it } from 'vitest';
import {
  attendanceRate,
  dateRangesOverlap,
  deriveInvoiceStatus,
  formatReference,
  invoiceTotals,
  isLate,
  lineTotals,
  roundMoney,
  timesOverlap,
  weightedAverage,
} from './calc';

describe('money', () => {
  it('rounds to 2dp without float drift', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01);
  });

  it('computes a line with VAT', () => {
    expect(lineTotals({ quantity: 3, unitPrice: 33.33, vatRate: 20 })).toEqual({ net: 99.99, vat: 20, total: 119.99 });
  });

  it('sums invoice totals across lines', () => {
    const t = invoiceTotals([
      { quantity: 1, unitPrice: 1200, vatRate: 0 },
      { quantity: 4, unitPrice: 150, vatRate: 20 },
    ]);
    expect(t.subtotal).toBe(1800);
    expect(t.vatTotal).toBe(120);
    expect(t.total).toBe(1920);
  });
});

describe('deriveInvoiceStatus', () => {
  const base = { total: 100, dueDate: '2026-10-01', today: '2026-09-20' };
  it('keeps DRAFT and VOID', () => {
    expect(deriveInvoiceStatus({ ...base, current: 'DRAFT', paid: 100 })).toBe('DRAFT');
    expect(deriveInvoiceStatus({ ...base, current: 'VOID', paid: 0 })).toBe('VOID');
  });
  it('moves ISSUED -> PARTIALLY_PAID -> PAID', () => {
    expect(deriveInvoiceStatus({ ...base, current: 'ISSUED', paid: 0 })).toBe('ISSUED');
    expect(deriveInvoiceStatus({ ...base, current: 'ISSUED', paid: 40 })).toBe('PARTIALLY_PAID');
    expect(deriveInvoiceStatus({ ...base, current: 'PARTIALLY_PAID', paid: 100 })).toBe('PAID');
  });
  it('is OVERDUE after the due date with a balance, but PAID wins', () => {
    expect(deriveInvoiceStatus({ ...base, current: 'ISSUED', paid: 40, today: '2026-10-02' })).toBe('OVERDUE');
    expect(deriveInvoiceStatus({ ...base, current: 'OVERDUE', paid: 100, today: '2026-10-02' })).toBe('PAID');
  });
  it('can go back from PAID when a payment is removed', () => {
    expect(deriveInvoiceStatus({ ...base, current: 'PAID', paid: 0 })).toBe('ISSUED');
  });
});

describe('attendanceRate', () => {
  it('returns null with nothing to count', () => {
    expect(attendanceRate([])).toBeNull();
    expect(attendanceRate(['EXCUSED'])).toBeNull();
  });
  it('counts LATE as attended and ignores EXCUSED', () => {
    expect(attendanceRate(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'])).toBe(66.7);
  });
});

describe('weightedAverage', () => {
  it('returns null with no scores', () => {
    expect(weightedAverage([])).toBeNull();
  });
  it('weights by assessment weight', () => {
    // 50% of weight 20 + 90% of weight 80 = 82
    expect(
      weightedAverage([
        { score: 5, maxScore: 10, weight: 20 },
        { score: 90, maxScore: 100, weight: 80 },
      ]),
    ).toBe(82);
  });
  it('falls back to a plain mean when all weights are zero', () => {
    expect(
      weightedAverage([
        { score: 5, maxScore: 10, weight: 0 },
        { score: 100, maxScore: 100, weight: 0 },
      ]),
    ).toBe(75);
  });
});

describe('overlaps and misc', () => {
  it('detects inclusive date overlap', () => {
    expect(dateRangesOverlap('2026-01-01', '2026-01-10', '2026-01-10', '2026-01-20')).toBe(true);
    expect(dateRangesOverlap('2026-01-01', '2026-01-09', '2026-01-10', '2026-01-20')).toBe(false);
  });
  it('treats back-to-back times as not overlapping', () => {
    expect(timesOverlap('09:00', '10:00', '10:00', '11:00')).toBe(false);
    expect(timesOverlap('09:00', '10:30', '10:00', '11:00')).toBe(true);
  });
  it('flags late submissions', () => {
    expect(isLate(new Date('2026-01-02T10:00:01Z'), new Date('2026-01-02T10:00:00Z'))).toBe(true);
    expect(isLate(new Date('2026-01-02T10:00:00Z'), new Date('2026-01-02T10:00:00Z'))).toBe(false);
  });
  it('formats references', () => {
    expect(formatReference('STU-', 7)).toBe('STU-0007');
    expect(formatReference('INV-2026-', 12, 5)).toBe('INV-2026-00012');
  });
});
