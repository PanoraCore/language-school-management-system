import { describe, expect, it } from 'vitest';
import { addDays, dayName, endOfMonth, fileSize, formatDate, fullName, initials, isoWeekday, money, startOfWeek } from './format';

describe('format helpers', () => {
  it('formats calendar dates without shifting the day', () => {
    expect(formatDate('2026-03-29')).toBe('29 Mar 2026');
    expect(formatDate('2026-03-29T00:00:00.000Z')).toBe('29 Mar 2026');
    expect(formatDate(null)).toBe('—');
  });

  it('formats money as GBP', () => {
    expect(money(1234.5)).toBe('£1,234.50');
  });

  it('builds names and initials', () => {
    expect(fullName({ firstName: 'Ana', lastName: 'Silva' })).toBe('Ana Silva');
    expect(initials({ firstName: 'ana', lastName: 'silva' })).toBe('AS');
    expect(fullName(null)).toBe('—');
  });

  it('does ISO weekday maths', () => {
    expect(isoWeekday('2026-01-11')).toBe(7);
    expect(startOfWeek('2026-01-11')).toBe('2026-01-05');
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(dayName(1)).toBe('Monday');
    expect(dayName(7, true)).toBe('Sun');
  });

  it('formats file sizes', () => {
    expect(fileSize(512)).toBe('512 B');
    expect(fileSize(2048)).toBe('2 KB');
    expect(fileSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });
});
