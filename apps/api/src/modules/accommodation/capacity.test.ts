import { describe, expect, it } from 'vitest';
import { maxConcurrent, placementFits } from './capacity';

describe('maxConcurrent', () => {
  it('is 0 with no overlapping ranges', () => {
    expect(maxConcurrent([{ startDate: '2026-01-01', endDate: '2026-01-10' }], '2026-02-01', '2026-02-10')).toBe(0);
  });

  it('counts ranges that overlap on the same day', () => {
    const ranges = [
      { startDate: '2026-01-01', endDate: '2026-01-31' },
      { startDate: '2026-01-15', endDate: '2026-02-15' },
    ];
    expect(maxConcurrent(ranges, '2026-01-20', '2026-01-25')).toBe(2);
  });

  it('does not add up ranges that never overlap each other', () => {
    // back-to-back stays inside the window never occupy the same day
    const ranges = [
      { startDate: '2026-01-01', endDate: '2026-01-10' },
      { startDate: '2026-01-11', endDate: '2026-01-20' },
    ];
    expect(maxConcurrent(ranges, '2026-01-01', '2026-01-31')).toBe(1);
  });

  it('treats range ends as inclusive', () => {
    const ranges = [{ startDate: '2026-01-01', endDate: '2026-01-10' }];
    expect(maxConcurrent(ranges, '2026-01-10', '2026-01-12')).toBe(1);
  });
});

describe('placementFits', () => {
  const existing = [{ startDate: '2026-03-01', endDate: '2026-03-31' }];
  it('allows a placement while under capacity', () => {
    expect(placementFits(2, existing, '2026-03-10', '2026-04-10')).toBe(true);
  });
  it('rejects a placement that would exceed capacity', () => {
    expect(placementFits(1, existing, '2026-03-31', '2026-04-10')).toBe(false);
  });
  it('allows a single room again once the previous stay has ended', () => {
    expect(placementFits(1, existing, '2026-04-01', '2026-04-10')).toBe(true);
  });
});
