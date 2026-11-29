import { type AttendanceMarkInput, attendanceRate, type AttendanceStatus } from '@lsms/shared';
import { addDays, isoDay, toDate, todayIso } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';

const studentSelect = { ...userRefSelect, studentProfile: { select: { studentNumber: true } } } as const;

/** The register for one lesson: every active student on the course and their mark (if any). */
export async function getRegister(lessonId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      course: { select: { id: true, code: true, name: true } },
      room: { select: { id: true, name: true } },
      teacher: { select: userRefSelect },
      attendance: { include: { markedBy: { select: userRefSelect } } },
    },
  });
  if (!lesson) throw notFound('Lesson');
  const enrolments = await prisma.enrolment.findMany({
    where: {
      courseId: lesson.courseId,
      OR: [{ status: 'ACTIVE' }, { student: { attendance: { some: { lessonId } } } }],
    },
    include: { student: { select: studentSelect } },
    orderBy: [{ student: { firstName: 'asc' } }, { student: { lastName: 'asc' } }],
  });
  const marks = new Map(lesson.attendance.map((a) => [a.studentId, a]));
  const { attendance: _a, ...lessonInfo } = lesson;
  return {
    lesson: lessonInfo,
    rows: enrolments.map((e) => ({ student: e.student, enrolmentStatus: e.status, attendance: marks.get(e.studentId) ?? null })),
  };
}

export async function markAttendance(lessonId: string, input: AttendanceMarkInput, markerId: string) {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw notFound('Lesson');
  if (lesson.status === 'CANCELLED') throw conflict('This lesson was cancelled');
  if (isoDay(lesson.date) > todayIso()) throw conflict('Attendance can only be taken on or after the lesson date');

  const studentIds = input.records.map((r) => r.studentId);
  if (new Set(studentIds).size !== studentIds.length) throw badRequest('Each student can only appear once');
  const enrolled = await prisma.enrolment.count({
    where: { courseId: lesson.courseId, studentId: { in: studentIds }, status: { in: ['ACTIVE', 'COMPLETED'] } },
  });
  if (enrolled !== studentIds.length) throw badRequest('Some students are not enrolled on this course');

  await prisma.$transaction(async (tx) => {
    for (const r of input.records) {
      const data = {
        status: r.status,
        minutesLate: r.status === 'LATE' ? (r.minutesLate ?? null) : null,
        note: r.note ?? null,
        markedById: markerId,
        markedAt: new Date(),
      };
      await tx.attendance.upsert({
        where: { lessonId_studentId: { lessonId, studentId: r.studentId } },
        create: { lessonId, studentId: r.studentId, ...data },
        update: data,
      });
    }
    if (input.completeLesson) await tx.lesson.update({ where: { id: lessonId }, data: { status: 'COMPLETED' } });
  });
  return getRegister(lessonId);
}

/** Per-student attendance counts and rate for a course. */
export async function courseAttendanceSummary(courseId: string) {
  const [enrolments, records, lessonsHeld] = await Promise.all([
    prisma.enrolment.findMany({
      where: { courseId, status: { not: 'WITHDRAWN' } },
      include: { student: { select: studentSelect } },
      orderBy: { student: { firstName: 'asc' } },
    }),
    prisma.attendance.findMany({ where: { lesson: { courseId } }, select: { studentId: true, status: true } }),
    prisma.lesson.count({ where: { courseId, status: 'COMPLETED' } }),
  ]);
  const byStudent = new Map<string, AttendanceStatus[]>();
  for (const r of records) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r.status]);
  return {
    lessonsHeld,
    students: enrolments.map((e) => {
      const statuses = byStudent.get(e.studentId) ?? [];
      return {
        student: e.student,
        counts: countStatuses(statuses),
        rate: attendanceRate(statuses),
      };
    }),
  };
}

export const countStatuses = (statuses: AttendanceStatus[]) => ({
  PRESENT: statuses.filter((s) => s === 'PRESENT').length,
  LATE: statuses.filter((s) => s === 'LATE').length,
  ABSENT: statuses.filter((s) => s === 'ABSENT').length,
  EXCUSED: statuses.filter((s) => s === 'EXCUSED').length,
});

/** A student's attendance, overall and per course (optionally limited to some courses). */
export async function studentAttendance(studentId: string, courseIds?: string[]) {
  const records = await prisma.attendance.findMany({
    where: { studentId, ...(courseIds && { lesson: { courseId: { in: courseIds } } }) },
    include: {
      lesson: {
        select: {
          id: true,
          date: true,
          startTime: true,
          endTime: true,
          topic: true,
          course: { select: { id: true, code: true, name: true } },
        },
      },
    },
    orderBy: { lesson: { date: 'desc' } },
  });
  const perCourse = new Map<string, { course: { id: string; code: string; name: string }; statuses: AttendanceStatus[] }>();
  for (const r of records) {
    const entry = perCourse.get(r.lesson.course.id) ?? { course: r.lesson.course, statuses: [] };
    entry.statuses.push(r.status);
    perCourse.set(r.lesson.course.id, entry);
  }
  const all = records.map((r) => r.status);
  return {
    overall: { counts: countStatuses(all), rate: attendanceRate(all) },
    courses: [...perCourse.values()].map((c) => ({ course: c.course, counts: countStatuses(c.statuses), rate: attendanceRate(c.statuses) })),
    records,
  };
}

/** Lessons from the last `days` days (including today) that still have no register taken. */
export function lessonsAwaitingRegister(courseIds: string[], days = 14) {
  const today = todayIso();
  return prisma.lesson.findMany({
    where: {
      courseId: { in: courseIds },
      status: 'SCHEDULED',
      date: { gte: toDate(addDays(today, -days)), lte: toDate(today) },
      attendance: { none: {} },
    },
    include: { course: { select: { id: true, code: true, name: true } }, room: { select: { name: true } } },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  });
}

/** School-wide attendance rate over a date range (for the admin dashboard). */
export async function schoolAttendanceRate(from: string, to: string) {
  const grouped = await prisma.attendance.groupBy({
    by: ['status'],
    where: { lesson: { date: { gte: toDate(from), lte: toDate(to) } } },
    _count: { _all: true },
  });
  const counts = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;
  const countable = counts.PRESENT + counts.LATE + counts.ABSENT;
  const rate = countable === 0 ? null : Math.round(((counts.PRESENT + counts.LATE) / countable) * 1000) / 10;
  return { rate, counts, marked: countable + counts.EXCUSED };
}
