import type { CalendarEventInput, EventAudience } from '@lsms/shared';
import { courseIdsOfStudent, courseIdsTaughtBy } from '../../lib/access';
import { toDate } from '../../lib/dates';
import { notFound } from '../../lib/errors';
import { type Prisma, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';

/**
 * Which calendar events a user can see:
 *  - office (ADMIN/STAFF): everything
 *  - teachers: ALL, EMPLOYEES, and COURSE events for courses they teach
 *  - students: ALL, STUDENTS, and COURSE events for courses they're on
 */
export function eventVisibility(role: AuthClaims['role'], courseIds: string[]): Prisma.CalendarEventWhereInput {
  if (role === 'ADMIN' || role === 'STAFF') return {};
  const audience: EventAudience = role === 'STUDENT' ? 'STUDENTS' : 'EMPLOYEES';
  return {
    OR: [{ audience: { in: ['ALL', audience] } }, { audience: 'COURSE', courseId: { in: courseIds } }],
  };
}

export async function listVisibleEvents(actor: AuthClaims, from: string, to: string) {
  const courseIds =
    actor.role === 'TEACHER'
      ? await courseIdsTaughtBy(prisma, actor.sub)
      : actor.role === 'STUDENT'
        ? await courseIdsOfStudent(prisma, actor.sub)
        : [];
  return prisma.calendarEvent.findMany({
    where: {
      AND: [
        eventVisibility(actor.role, courseIds),
        { startAt: { lt: new Date(toDate(to).getTime() + 86_400_000) } },
        { OR: [{ endAt: { gte: toDate(from) } }, { endAt: null, startAt: { gte: toDate(from) } }] },
      ],
    },
    include: { course: { select: { id: true, code: true, name: true } } },
    orderBy: { startAt: 'asc' },
  });
}

const eventData = (input: Partial<CalendarEventInput>) => {
  const { startAt, endAt, ...rest } = input;
  return {
    ...rest,
    ...(startAt && { startAt: new Date(startAt) }),
    ...(endAt !== undefined && { endAt: endAt ? new Date(endAt) : null }),
    ...(rest.audience && rest.audience !== 'COURSE' && { courseId: null }),
  };
};

export function createEvent(actorId: string, input: CalendarEventInput) {
  return prisma.calendarEvent.create({
    data: { ...eventData(input), createdById: actorId } as Prisma.CalendarEventUncheckedCreateInput,
  });
}

export async function updateEvent(id: string, input: CalendarEventInput) {
  if (!(await prisma.calendarEvent.findUnique({ where: { id } }))) throw notFound('Event');
  return prisma.calendarEvent.update({ where: { id }, data: eventData(input) });
}

export async function deleteEvent(id: string) {
  if (!(await prisma.calendarEvent.findUnique({ where: { id } }))) throw notFound('Event');
  await prisma.calendarEvent.delete({ where: { id } });
}
