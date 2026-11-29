import { describe, expect, it } from 'vitest';
import { findClashes, type PlanLesson, planLessons, type PlanSlot } from './planner';

// 2026-01-05 is a Monday
const monSlot: PlanSlot = { id: 's1', dayOfWeek: 1, startTime: '09:00', endTime: '11:00', roomId: 'r1', teacherId: 't1' };
const wedSlot: PlanSlot = { id: 's2', dayOfWeek: 3, startTime: '14:00', endTime: '15:00', roomId: null, teacherId: null };
const range = { startDate: '2026-01-05', endDate: '2026-01-18' }; // two weeks

const lesson = (over: Partial<PlanLesson>): PlanLesson => ({
  id: 'l',
  slotId: 's1',
  date: '2026-01-05',
  startTime: '09:00',
  endTime: '11:00',
  roomId: 'r1',
  teacherId: 't1',
  status: 'SCHEDULED',
  holidayId: null,
  cancelReason: null,
  hasAttendance: false,
  ...over,
});

describe('planLessons', () => {
  it('creates one lesson per matching weekday in range', () => {
    const plan = planLessons({ ...range, slots: [monSlot, wedSlot], holidays: [], existing: [] });
    expect(plan.create.map((l) => `${l.slotId}@${l.date}`)).toEqual([
      's1@2026-01-05',
      's1@2026-01-12',
      's2@2026-01-07',
      's2@2026-01-14',
    ]);
    expect(plan.update).toHaveLength(0);
    expect(plan.remove).toHaveLength(0);
  });

  it('returns nothing for an inverted range', () => {
    const plan = planLessons({ startDate: '2026-02-01', endDate: '2026-01-01', slots: [monSlot], holidays: [], existing: [] });
    expect(plan.create).toHaveLength(0);
  });

  it('creates lessons inside a holiday as CANCELLED with the holiday reason', () => {
    const plan = planLessons({
      ...range,
      slots: [monSlot],
      holidays: [{ id: 'h1', title: 'Bank holiday', startDate: '2026-01-12', endDate: '2026-01-12' }],
      existing: [],
    });
    const cancelled = plan.create.find((l) => l.date === '2026-01-12');
    expect(cancelled).toMatchObject({ status: 'CANCELLED', holidayId: 'h1', cancelReason: 'Bank holiday' });
    expect(plan.create.find((l) => l.date === '2026-01-05')?.status).toBe('SCHEDULED');
  });

  it('is idempotent when nothing changed', () => {
    const existing = [lesson({ id: 'a', date: '2026-01-05' }), lesson({ id: 'b', date: '2026-01-12' })];
    const plan = planLessons({ ...range, slots: [monSlot], holidays: [], existing });
    expect(plan).toEqual({ create: [], update: [], remove: [] });
  });

  it('updates times/room of future scheduled lessons when the slot changes', () => {
    const moved = { ...monSlot, startTime: '10:00', endTime: '12:00', roomId: 'r2' };
    const plan = planLessons({ ...range, slots: [moved], holidays: [], existing: [lesson({ id: 'a' })] });
    expect(plan.update).toEqual([
      {
        id: 'a',
        data: expect.objectContaining({ startTime: '10:00', endTime: '12:00', roomId: 'r2', status: 'SCHEDULED' }),
      },
    ]);
  });

  it('never touches completed lessons or lessons with attendance', () => {
    const moved = { ...monSlot, startTime: '10:00' };
    const existing = [
      lesson({ id: 'done', status: 'COMPLETED' }),
      lesson({ id: 'marked', date: '2026-01-12', hasAttendance: true }),
    ];
    const plan = planLessons({ ...range, slots: [moved], holidays: [], existing });
    expect(plan.update).toHaveLength(0);
    // and when the slot is removed entirely they are kept
    const removed = planLessons({ ...range, slots: [], holidays: [], existing });
    expect(removed.remove).toHaveLength(0);
  });

  it('removes untouched lessons that fall outside the new range or slot set', () => {
    const existing = [lesson({ id: 'keep' }), lesson({ id: 'gone', date: '2026-01-19' })];
    const plan = planLessons({ ...range, slots: [monSlot], holidays: [], existing });
    expect(plan.remove).toEqual(['gone']);
  });

  it('leaves one-off lessons (no slot) alone', () => {
    const plan = planLessons({ ...range, slots: [], holidays: [], existing: [lesson({ id: 'extra', slotId: null })] });
    expect(plan.remove).toHaveLength(0);
  });

  it('keeps manual cancellations but restores lessons once their holiday is gone', () => {
    const existing = [
      lesson({ id: 'manual', status: 'CANCELLED', cancelReason: 'Teacher ill' }),
      lesson({ id: 'hol', date: '2026-01-12', status: 'CANCELLED', holidayId: 'h1', cancelReason: 'Closed' }),
    ];
    const plan = planLessons({ ...range, slots: [monSlot], holidays: [], existing });
    expect(plan.update).toEqual([
      { id: 'hol', data: expect.objectContaining({ status: 'SCHEDULED', holidayId: null, cancelReason: null }) },
    ]);
  });
});

describe('findClashes', () => {
  const base = { courseId: 'c1', date: '2026-01-05', startTime: '09:00', endTime: '11:00', roomId: 'r1', teacherId: 't1' };

  it('reports room and teacher double-bookings on overlapping times', () => {
    const clashes = findClashes([base], [{ ...base, id: 'o1', courseId: 'c2', startTime: '10:00', endTime: '12:00' }]);
    expect(clashes.map((c) => c.kind).sort()).toEqual(['ROOM', 'TEACHER']);
  });

  it('ignores back-to-back lessons, other days, and the lesson itself', () => {
    const others = [
      { ...base, id: 'o1', courseId: 'c2', startTime: '11:00', endTime: '12:00' },
      { ...base, id: 'o2', courseId: 'c2', date: '2026-01-06' },
      { ...base, id: 'self' },
    ];
    expect(findClashes([{ ...base, id: 'self' }], others)).toEqual([]);
  });

  it('does not treat two unassigned rooms as a clash', () => {
    const c = { ...base, roomId: null, teacherId: null };
    expect(findClashes([c], [{ ...c, id: 'o1', courseId: 'c2' }])).toEqual([]);
  });
});
