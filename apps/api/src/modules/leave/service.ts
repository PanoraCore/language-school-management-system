import type { LeaveRequestInput, LeaveStatus } from '@lsms/shared';
import { toDate } from '../../lib/dates';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { type Prisma, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { userRefSelect } from '../../lib/users';
import { hasPermission } from '../../middleware/auth';

const leaveInclude = {
  employee: { select: { ...userRefSelect, employeeProfile: { select: { jobTitle: true, department: true } } } },
  reviewedBy: { select: userRefSelect },
} satisfies Prisma.LeaveRequestInclude;

export interface LeaveFilters {
  employeeId?: string;
  status?: LeaveStatus;
  from?: string; // overlaps [from, to]
  to?: string;
}

export function listLeave(f: LeaveFilters) {
  return prisma.leaveRequest.findMany({
    where: {
      ...(f.employeeId && { employeeId: f.employeeId }),
      ...(f.status && { status: f.status }),
      ...(f.to && { startDate: { lte: toDate(f.to) } }),
      ...(f.from && { endDate: { gte: toDate(f.from) } }),
    },
    include: leaveInclude,
    orderBy: { startDate: 'asc' },
  });
}

export async function requestLeave(actor: AuthClaims, input: LeaveRequestInput) {
  const employeeId = input.employeeId ?? actor.sub;
  const onBehalf = employeeId !== actor.sub;
  if (onBehalf && !hasPermission(actor, 'MEETINGS_TASKS')) throw forbidden('You can only request your own leave');

  const employee = await prisma.user.findFirst({
    where: { id: employeeId, role: { in: ['ADMIN', 'STAFF', 'TEACHER'] } },
    select: { id: true },
  });
  if (!employee) throw badRequest('Leave can only be recorded for staff or teachers');

  const startDate = toDate(input.startDate);
  const endDate = toDate(input.endDate);
  const overlapping = await prisma.leaveRequest.findFirst({
    where: { employeeId, status: { not: 'REJECTED' }, startDate: { lte: endDate }, endDate: { gte: startDate } },
  });
  if (overlapping) throw conflict('This overlaps an existing leave request');

  return prisma.leaveRequest.create({
    data: {
      employeeId,
      type: input.type,
      startDate,
      endDate,
      reason: input.reason,
      // leave recorded by a manager on someone's behalf is approved straight away
      ...(onBehalf && { status: 'APPROVED', reviewedById: actor.sub, reviewedAt: new Date() }),
    },
    include: leaveInclude,
  });
}

export async function reviewLeave(actor: AuthClaims, id: string, status: 'APPROVED' | 'REJECTED') {
  const existing = await prisma.leaveRequest.findUnique({ where: { id } });
  if (!existing) throw notFound('Leave request');
  if (existing.employeeId === actor.sub) throw forbidden('You cannot review your own leave');
  return prisma.leaveRequest.update({
    where: { id },
    data: { status, reviewedById: actor.sub, reviewedAt: new Date() },
    include: leaveInclude,
  });
}

/** Employees can withdraw their own pending requests; managers can delete any. */
export async function deleteLeave(actor: AuthClaims, id: string) {
  const existing = await prisma.leaveRequest.findUnique({ where: { id } });
  if (!existing) throw notFound('Leave request');
  const isManager = hasPermission(actor, 'MEETINGS_TASKS');
  if (!isManager && (existing.employeeId !== actor.sub || existing.status !== 'PENDING')) {
    throw forbidden('Only pending requests can be withdrawn');
  }
  await prisma.leaveRequest.delete({ where: { id } });
}
