import { EXAM_TYPES } from '@lsms/shared';
import { courseIdsOfStudent, courseIdsTaughtBy } from '../../lib/access';
import { isoDay, toDate } from '../../lib/dates';
import { type Prisma, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { listVisibleEvents } from '../calendar/service';
import { listMeetings } from '../meetings/service';
import { lessonInclude } from './service';

/** Lessons a teacher is responsible for: ones assigned to them, or unassigned lessons on their courses. */
export function teacherLessonWhere(teacherId: string, courseIds: string[]): Prisma.LessonWhereInput {
  return {
    courseId: { in: courseIds },
    OR: [{ teacherId }, { teacherId: null }],
  };
}

/**
 * A person's own timetable for a date range:
 *  - teachers: their lessons + meetings they're in
 *  - students: lessons of their ACTIVE courses
 *  - office staff: their meetings
 * Cancelled lessons are included (flagged by status) so people can see what isn't happening.
 */
export async function personalTimetable(actor: AuthClaims, from: string, to: string) {
  const dateRange = { gte: toDate(from), lte: toDate(to) };
  let lessonWhere: Prisma.LessonWhereInput | null = null;
  if (actor.role === 'TEACHER') {
    lessonWhere = teacherLessonWhere(actor.sub, await courseIdsTaughtBy(prisma, actor.sub));
  } else if (actor.role === 'STUDENT') {
    lessonWhere = { courseId: { in: await courseIdsOfStudent(prisma, actor.sub, true) } };
  }
  const [lessons, meetings] = await Promise.all([
    lessonWhere
      ? prisma.lesson.findMany({
          where: { ...lessonWhere, date: dateRange },
          include: lessonInclude,
          orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
        })
      : Promise.resolve([]),
    actor.role === 'STUDENT' ? Promise.resolve([]) : listMeetings({ from, to, userId: actor.sub }),
  ]);
  return { lessons, meetings };
}

export type ImportantDateType =
  | 'COURSE_START'
  | 'COURSE_END'
  | 'EXAM'
  | 'ASSESSMENT'
  | 'HOMEWORK'
  | 'HOLIDAY'
  | 'EVENT';

export interface ImportantDate {
  id: string;
  date: string; // YYYY-MM-DD
  type: ImportantDateType;
  title: string;
  course?: { id: string; code: string; name: string } | null;
}

/** Everything a student should know is coming up, merged into one sorted list. */
export async function importantDates(actor: AuthClaims, from: string, to: string): Promise<ImportantDate[]> {
  const courseIds = await courseIdsOfStudent(prisma, actor.sub);
  const range = { gte: toDate(from), lte: toDate(to) };
  const courseSelect = { select: { id: true, code: true, name: true } } as const;

  const [courses, assessments, assignments, holidays, events] = await Promise.all([
    prisma.course.findMany({
      where: { id: { in: courseIds }, OR: [{ startDate: range }, { endDate: range }] },
      select: { id: true, code: true, name: true, startDate: true, endDate: true },
    }),
    prisma.assessment.findMany({ where: { courseId: { in: courseIds }, date: range }, include: { course: courseSelect } }),
    prisma.assignment.findMany({
      where: {
        courseId: { in: courseIds },
        publishedAt: { not: null },
        dueAt: { gte: toDate(from), lt: new Date(toDate(to).getTime() + 86_400_000) },
      },
      include: { course: courseSelect },
    }),
    prisma.holiday.findMany({
      where: { OR: [{ courseId: null }, { courseId: { in: courseIds } }], startDate: { lte: toDate(to) }, endDate: { gte: toDate(from) } },
      include: { course: courseSelect },
    }),
    listVisibleEvents(actor, from, to),
  ]);

  const out: ImportantDate[] = [];
  for (const c of courses) {
    const course = { id: c.id, code: c.code, name: c.name };
    const start = isoDay(c.startDate);
    const end = isoDay(c.endDate);
    if (start >= from && start <= to) out.push({ id: `${c.id}:start`, date: start, type: 'COURSE_START', title: `${c.name} starts`, course });
    if (end >= from && end <= to) out.push({ id: `${c.id}:end`, date: end, type: 'COURSE_END', title: `${c.name} ends`, course });
  }
  for (const a of assessments) {
    out.push({
      id: a.id,
      date: isoDay(a.date),
      type: EXAM_TYPES.includes(a.type) ? 'EXAM' : 'ASSESSMENT',
      title: a.title,
      course: a.course,
    });
  }
  for (const h of assignments) {
    out.push({ id: h.id, date: h.dueAt.toISOString().slice(0, 10), type: 'HOMEWORK', title: `${h.title} due`, course: h.course });
  }
  for (const h of holidays) {
    const date = isoDay(h.startDate) < from ? from : isoDay(h.startDate);
    out.push({ id: h.id, date, type: 'HOLIDAY', title: h.title, course: h.course });
  }
  for (const e of events) {
    out.push({
      id: e.id,
      date: e.startAt.toISOString().slice(0, 10),
      type: e.type === 'EXAM' ? 'EXAM' : e.type === 'HOLIDAY' ? 'HOLIDAY' : 'EVENT',
      title: e.title,
      course: e.course,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
