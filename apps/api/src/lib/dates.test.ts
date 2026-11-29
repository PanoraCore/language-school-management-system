import { describe, expect, it } from 'vitest';
import { addDays, eachDay, isoDay, isoWeekday, startOfWeek, toDate, todayIso } from './dates';

describe('dates', () => {
  it('round-trips YYYY-MM-DD through UTC midnight', () => {
    expect(isoDay(toDate('2026-03-29'))).toBe('2026-03-29'); // UK clocks change this day
    expect(toDate('2026-03-29').toISOString()).toBe('2026-03-29T00:00:00.000Z');
  });

  it('rejects invalid dates', () => {
    expect(() => toDate('2026-13-45')).toThrow();
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('uses ISO weekdays (Monday = 1, Sunday = 7)', () => {
    expect(isoWeekday('2026-01-05')).toBe(1);
    expect(isoWeekday('2026-01-11')).toBe(7);
    expect(startOfWeek('2026-01-11')).toBe('2026-01-05');
  });

  it('lists every day inclusively', () => {
    expect(eachDay('2026-01-30', '2026-02-02')).toEqual(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02']);
    expect(eachDay('2026-02-02', '2026-01-30')).toEqual([]);
  });

  it("uses London's calendar for today", () => {
    // 23:30 UTC on 31 July is already 1 August in London (BST)
    expect(todayIso(new Date('2026-07-31T23:30:00Z'))).toBe('2026-08-01');
    expect(todayIso(new Date('2026-01-31T23:30:00Z'))).toBe('2026-01-31');
  });
});
