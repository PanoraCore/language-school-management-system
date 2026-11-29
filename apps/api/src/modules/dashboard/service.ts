import { courseIdsOfStudent, courseIdsTaughtBy } from '../../lib/access';
import { addDays, toDate, todayIso } from '../../lib/dates';
import { prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { userRefSelect } from '../../lib/users';
import { hasPermission } from '../../middleware/auth';
import { lessonsAwaitingRegister, schoolAttendanceRate, studentAttendance } from '../attendance/service';
import { listVisibleEvents } from '../calendar/service';
import { financeSummary } from '../finance/service';
import { studentGrades } from '../grades/service';
import { listMeetings } from '../meetings/service';
import { unreadTotal } from '../messaging/service';
import { lessonInclude } from '../timetable/service';
import { importantDates, teacherLessonWhere } from '../timetable/personal';

const openTaskInclude = { assignee: { select: userRefSelect }, createdBy: { select: userRefSelect } } as const;

export async function adminDashboard(actor: AuthClaims) {
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-01`;
  const in30 = addDays(today, 30);

  const [students, employees, activeCourses, lessonsToday, attendance, tasks, absence, events, meetings, unread] =
    await Promise.all([
      prisma.user.count({ where: { role: 'STUDENT', isActive: true } }),
      prisma.user.count({ where: { role: { in: ['ADMIN', 'STAFF', 'TEACHER'] }, isActive: true } }),
      prisma.course.count({ where: { status: 'ACTIVE' } }),
      prisma.lesson.count({ where: { date: toDate(today), status: { not: 'CANCELLED' } } }),
      schoolAttendanceRate(addDays(today, -30), today),
      prisma.task.findMany({
        where: { status: { not: 'DONE' }, OR: [{ assigneeId: actor.sub }, { createdById: actor.sub }] },
        include: openTaskInclude,
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        take: 6,
      }),
      prisma.leaveRequest.findMany({
        where: { status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: toDate(in30) }, endDate: { gte: toDate(today) } },
        include: {
          employee: { select: { ...userRefSelect, employeeProfile: { select: { department: true, jobTitle: true } } } },
        },
        orderBy: { startDate: 'asc' },
        take: 6,
      }),
      listVisibleEvents(actor, today, addDays(today, 14)),
      listMeetings({ from: today, to: addDays(today, 7), userId: actor.sub }),
      unreadTotal(actor.sub),
    ]);

  const finance = hasPermission(actor, 'FINANCE') ? await financeSummary(monthStart, today) : null;

  return {
    counts: { students, employees, activeCourses, lessonsToday },
    attendance,
    finance: finance && {
      received: finance.received,
      outstanding: finance.outstanding,
      overdue: finance.overdue,
      moneyIn: finance.moneyIn,
      moneyOut: finance.moneyOut,
    },
    tasks,
    staffAbsence: absence,
    upcomingEvents: events.slice(0, 8),
    upcomingMeetings: meetings.slice(0, 5),
    unreadMessages: unread,
  };
}

export async function teacherDashboard(actor: AuthClaims) {
  const today = todayIso();
  const courseIds = await courseIdsTaughtBy(prisma, actor.sub);
  const [courses, lessonsToday, awaiting, toMark, meetings, tasks, unread] = await Promise.all([
    prisma.course.findMany({
      where: { id: { in: courseIds }, status: { in: ['ACTIVE', 'DRAFT'] } },
      select: {
        id: true,
        code: true,
        name: true,
        level: true,
        status: true,
        _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.lesson.findMany({
      where: { ...teacherLessonWhere(actor.sub, courseIds), date: toDate(today) },
      include: lessonInclude,
      orderBy: { startTime: 'asc' },
    }),
    lessonsAwaitingRegister(courseIds),
    prisma.submission.findMany({
      where: { status: 'SUBMITTED', assignment: { courseId: { in: courseIds } } },
      include: {
        student: { select: userRefSelect },
        assignment: { select: { id: true, title: true, course: { select: { code: true } } } },
      },
      orderBy: { submittedAt: 'asc' },
      take: 8,
    }),
    listMeetings({ from: today, to: addDays(today, 7), userId: actor.sub }),
    prisma.task.findMany({
      where: { assigneeId: actor.sub, status: { not: 'DONE' } },
      include: openTaskInclude,
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }],
      take: 6,
    }),
    unreadTotal(actor.sub),
  ]);
  const toMarkCount = await prisma.submission.count({
    where: { status: 'SUBMITTED', assignment: { courseId: { in: courseIds } } },
  });
  return {
    courses,
    lessonsToday,
    awaitingRegister: awaiting,
    submissionsToMark: { count: toMarkCount, items: toMark },
    upcomingMeetings: meetings,
    tasks,
    unreadMessages: unread,
  };
}

export async function studentDashboard(actor: AuthClaims) {
  const today = todayIso();
  const activeCourseIds = await courseIdsOfStudent(prisma, actor.sub, true);
  const [nextLessons, homework, grades, attendance, dates, unread] = await Promise.all([
    prisma.lesson.findMany({
      where: { courseId: { in: activeCourseIds }, date: { gte: toDate(today), lte: toDate(addDays(today, 7)) } },
      include: lessonInclude,
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
      take: 8,
    }),
    prisma.assignment.findMany({
      where: {
        courseId: { in: activeCourseIds },
        publishedAt: { not: null },
        dueAt: { gte: toDate(addDays(today, -7)) },
        submissions: { none: { studentId: actor.sub } },
      },
      include: { course: { select: { id: true, code: true, name: true } } },
      orderBy: { dueAt: 'asc' },
      take: 6,
    }),
    studentGrades(actor.sub, { publishedOnly: true }),
    studentAttendance(actor.sub),
    importantDates(actor, today, addDays(today, 60)),
    unreadTotal(actor.sub),
  ]);
  const recentGrades = grades
    .flatMap((c) => c.assessments.filter((a) => a.grade).map((a) => ({ course: c.course, assessment: a })))
    .sort((a, b) => b.assessment.date.getTime() - a.assessment.date.getTime())
    .slice(0, 5);
  return {
    nextLessons,
    homeworkDue: homework.map((h) => ({ ...h, overdue: h.dueAt < new Date() })),
    recentGrades,
    courseAverages: grades.map((g) => ({ course: g.course, average: g.average })),
    attendance: attendance.overall,
    importantDates: dates.slice(0, 8),
    unreadMessages: unread,
  };
}
