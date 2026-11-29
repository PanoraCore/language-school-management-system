import type { MeetingInput, MeetingResponse } from '@lsms/shared';
import { toDate } from '../../lib/dates';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { type Prisma, prisma, type Tx } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { userRefSelect } from '../../lib/users';
import { hasPermission } from '../../middleware/auth';

export const meetingInclude = {
  room: { select: { id: true, name: true } },
  organizer: { select: userRefSelect },
  attendees: { select: { response: true, user: { select: userRefSelect } } },
} satisfies Prisma.MeetingInclude;

export interface MeetingFilters {
  from: string;
  to: string;
  userId?: string; // only meetings this user organises or attends
}

export function listMeetings(f: MeetingFilters) {
  return prisma.meeting.findMany({
    where: {
      startAt: { lt: new Date(toDate(f.to).getTime() + 86_400_000) },
      endAt: { gte: toDate(f.from) },
      ...(f.userId && { OR: [{ organizerId: f.userId }, { attendees: { some: { userId: f.userId } } }] }),
    },
    include: meetingInclude,
    orderBy: { startAt: 'asc' },
  });
}

export async function getMeeting(id: string) {
  const meeting = await prisma.meeting.findUnique({ where: { id }, include: meetingInclude });
  if (!meeting) throw notFound('Meeting');
  return meeting;
}

/** Meetings are between employees only. */
async function assertAttendees(tx: Tx, ids: string[]) {
  const found = await tx.user.count({
    where: { id: { in: ids }, role: { in: ['ADMIN', 'STAFF', 'TEACHER'] }, isActive: true },
  });
  if (found !== new Set(ids).size) throw badRequest('Only active staff and teachers can be invited to meetings');
}

export async function createMeeting(actor: AuthClaims, input: MeetingInput) {
  const attendeeIds = [...new Set([...input.attendeeIds, actor.sub])];
  const id = await prisma.$transaction(async (tx) => {
    await assertAttendees(tx, attendeeIds);
    const { attendeeIds: _a, startAt, endAt, ...rest } = input;
    const meeting = await tx.meeting.create({
      data: {
        ...rest,
        startAt: new Date(startAt),
        endAt: new Date(endAt),
        organizerId: actor.sub,
        attendees: {
          create: attendeeIds.map((userId) => ({ userId, response: userId === actor.sub ? 'ACCEPTED' : 'PENDING' })),
        },
      },
      select: { id: true },
    });
    return meeting.id;
  });
  return getMeeting(id);
}

function assertCanEdit(actor: AuthClaims, organizerId: string) {
  if (actor.sub !== organizerId && !hasPermission(actor, 'MEETINGS_TASKS')) {
    throw forbidden('Only the organiser can change this meeting');
  }
}

export async function updateMeeting(actor: AuthClaims, id: string, input: MeetingInput) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.meeting.findUnique({ where: { id } });
    if (!existing) throw notFound('Meeting');
    assertCanEdit(actor, existing.organizerId);
    const attendeeIds = [...new Set([...input.attendeeIds, existing.organizerId])];
    await assertAttendees(tx, attendeeIds);
    const { attendeeIds: _a, startAt, endAt, ...rest } = input;
    const timeChanged = new Date(startAt).getTime() !== existing.startAt.getTime();
    await tx.meeting.update({ where: { id }, data: { ...rest, startAt: new Date(startAt), endAt: new Date(endAt) } });
    await tx.meetingAttendee.deleteMany({ where: { meetingId: id, userId: { notIn: attendeeIds } } });
    await tx.meetingAttendee.createMany({
      data: attendeeIds.map((userId) => ({ meetingId: id, userId })),
      skipDuplicates: true,
    });
    // a new time means everyone needs to respond again
    if (timeChanged) {
      await tx.meetingAttendee.updateMany({
        where: { meetingId: id, userId: { not: existing.organizerId } },
        data: { response: 'PENDING' },
      });
    }
  });
  return getMeeting(id);
}

export async function deleteMeeting(actor: AuthClaims, id: string) {
  const existing = await prisma.meeting.findUnique({ where: { id } });
  if (!existing) throw notFound('Meeting');
  assertCanEdit(actor, existing.organizerId);
  await prisma.meeting.delete({ where: { id } });
}

export async function respondToMeeting(userId: string, meetingId: string, response: MeetingResponse) {
  const attendee = await prisma.meetingAttendee.findUnique({ where: { meetingId_userId: { meetingId, userId } } });
  if (!attendee) throw notFound('Meeting invitation');
  await prisma.meetingAttendee.update({ where: { meetingId_userId: { meetingId, userId } }, data: { response } });
  return getMeeting(meetingId);
}
