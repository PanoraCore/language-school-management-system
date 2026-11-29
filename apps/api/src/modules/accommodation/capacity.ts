// Pure capacity maths for accommodation placements (inclusive 'YYYY-MM-DD' ranges).

export interface DateRange {
  startDate: string;
  endDate: string;
}

/**
 * The largest number of `ranges` that are occupied on any single day within [start, end].
 * Occupancy only increases on a range's start date, so it's enough to check `start` itself
 * and every range start that falls inside the window.
 */
export function maxConcurrent(ranges: DateRange[], start: string, end: string): number {
  const overlapping = ranges.filter((r) => r.startDate <= end && start <= r.endDate);
  const checkpoints = [start, ...overlapping.map((r) => r.startDate).filter((d) => d > start && d <= end)];
  let max = 0;
  for (const day of checkpoints) {
    const count = overlapping.filter((r) => r.startDate <= day && day <= r.endDate).length;
    if (count > max) max = count;
  }
  return max;
}

/** True when one more placement over [start, end] still fits within capacity. */
export const placementFits = (capacity: number, existing: DateRange[], start: string, end: string) =>
  maxConcurrent(existing, start, end) < capacity;
