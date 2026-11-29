// Pure lesson-generation logic: given a course's date range, weekly slots, holidays and the
// lessons that already exist, work out which lessons to create, update and remove.
// Lessons that already carry history (COMPLETED, or with attendance marked) are never touched.
import { timesOverlap } from '@lsms/shared';
import { eachDay, isoWeekday } from '../../lib/dates';

export interface PlanSlot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string | null;
  teacherId: string | null;
}

export interface PlanHoliday {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
}

export interface PlanLesson {
  id: string;
  slotId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  roomId: string | null;
  teacherId: string | null;
  status: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
  holidayId: string | null;
  cancelReason: string | null;
  hasAttendance: boolean;
}

export interface LessonDraft {
  slotId: string;
  date: string;
  startTime: string;
  endTime: string;
  roomId: string | null;
  teacherId: string | null;
  status: 'SCHEDULED' | 'CANCELLED';
  holidayId: string | null;
  cancelReason: string | null;
}

export interface LessonPlan {
  create: LessonDraft[];
  update: { id: string; data: Omit<LessonDraft, 'slotId' | 'date'> }[];
  remove: string[];
}

export const holidayOn = (date: string, holidays: PlanHoliday[]) =>
  holidays.find((h) => h.startDate <= date && date <= h.endDate) ?? null;

const isLocked = (l: PlanLesson) => l.status === 'COMPLETED' || l.hasAttendance;

export function planLessons(args: {
  startDate: string;
  endDate: string;
  slots: PlanSlot[];
  holidays: PlanHoliday[];
  existing: PlanLesson[];
}): LessonPlan {
  const { startDate, endDate, slots, holidays, existing } = args;
  const plan: LessonPlan = { create: [], update: [], remove: [] };

  const existingByKey = new Map<string, PlanLesson>();
  for (const l of existing) if (l.slotId) existingByKey.set(`${l.slotId}|${l.date}`, l);

  const days = startDate <= endDate ? eachDay(startDate, endDate) : [];
  const wanted = new Set<string>();

  for (const slot of slots) {
    for (const date of days) {
      if (isoWeekday(date) !== slot.dayOfWeek) continue;
      const key = `${slot.id}|${date}`;
      wanted.add(key);
      const holiday = holidayOn(date, holidays);
      const current = existingByKey.get(key);

      if (!current) {
        plan.create.push({
          slotId: slot.id,
          date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          roomId: slot.roomId,
          teacherId: slot.teacherId,
          status: holiday ? 'CANCELLED' : 'SCHEDULED',
          holidayId: holiday?.id ?? null,
          cancelReason: holiday?.title ?? null,
        });
        continue;
      }
      if (isLocked(current)) continue;

      // A lesson cancelled by hand (not by a holiday) stays cancelled.
      const manuallyCancelled = current.status === 'CANCELLED' && !current.holidayId;
      const data = {
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomId: slot.roomId,
        teacherId: slot.teacherId,
        status: (holiday || manuallyCancelled ? 'CANCELLED' : 'SCHEDULED') as LessonDraft['status'],
        holidayId: holiday?.id ?? null,
        cancelReason: holiday ? holiday.title : manuallyCancelled ? current.cancelReason : null,
      };
      const changed = (Object.keys(data) as (keyof typeof data)[]).some((k) => data[k] !== current[k]);
      if (changed) plan.update.push({ id: current.id, data });
    }
  }

  for (const l of existing) {
    if (l.slotId && !wanted.has(`${l.slotId}|${l.date}`) && !isLocked(l)) plan.remove.push(l.id);
  }
  return plan;
}

export interface ClashCandidate {
  id?: string;
  courseId: string;
  date: string;
  startTime: string;
  endTime: string;
  roomId: string | null;
  teacherId: string | null;
}

export interface Clash {
  kind: 'ROOM' | 'TEACHER';
  date: string;
  startTime: string;
  endTime: string;
  otherLessonId: string;
  otherCourseId: string;
}

/** Room/teacher double-bookings between candidate lessons and other (non-cancelled) lessons. */
export function findClashes(candidates: ClashCandidate[], others: (ClashCandidate & { id: string })[]): Clash[] {
  const clashes: Clash[] = [];
  for (const c of candidates) {
    for (const o of others) {
      if (o.id === c.id || o.date !== c.date) continue;
      if (!timesOverlap(c.startTime, c.endTime, o.startTime, o.endTime)) continue;
      const base = { date: c.date, startTime: c.startTime, endTime: c.endTime, otherLessonId: o.id, otherCourseId: o.courseId };
      if (c.roomId && c.roomId === o.roomId) clashes.push({ kind: 'ROOM', ...base });
      if (c.teacherId && c.teacherId === o.teacherId) clashes.push({ kind: 'TEACHER', ...base });
    }
  }
  return clashes;
}
