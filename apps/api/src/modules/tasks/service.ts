import type { ListQuery, TaskInput, TaskPriority, TaskStatus } from '@lsms/shared';
import { toDate } from '../../lib/dates';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { contains, pageArgs, paginated, sortArgs } from '../../lib/list';
import { type Prisma, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { userRefSelect } from '../../lib/users';
import { hasPermission } from '../../middleware/auth';

const taskInclude = {
  assignee: { select: userRefSelect },
  createdBy: { select: userRefSelect },
  _count: { select: { comments: true } },
} satisfies Prisma.TaskInclude;

export interface TaskFilters {
  assigneeId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  open?: boolean; // exclude DONE
}

export async function listTasks(q: ListQuery, f: TaskFilters) {
  const where: Prisma.TaskWhereInput = {
    ...(f.assigneeId && { assigneeId: f.assigneeId }),
    ...(f.status && { status: f.status }),
    ...(f.priority && { priority: f.priority }),
    ...(f.open && { status: { not: 'DONE' } }),
    ...(q.search && { OR: [{ title: contains(q.search) }, { description: contains(q.search) }, { category: contains(q.search) }] }),
  };
  const orderBy = sortArgs<Prisma.TaskOrderByWithRelationInput | Prisma.TaskOrderByWithRelationInput[]>(
    q,
    {
      dueDate: (o) => [{ dueDate: { sort: o, nulls: 'last' } }, { createdAt: 'desc' }],
      priority: (o) => ({ priority: o }),
      status: (o) => ({ status: o }),
      title: (o) => ({ title: o }),
      createdAt: (o) => ({ createdAt: o }),
    },
    'dueDate',
  );
  const [items, total] = await prisma.$transaction([
    prisma.task.findMany({ where, include: taskInclude, orderBy, ...pageArgs(q) }),
    prisma.task.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getTask(actor: AuthClaims, id: string) {
  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      ...taskInclude,
      comments: { include: { author: { select: userRefSelect } }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!task) throw notFound('Task');
  assertCanSee(actor, task);
  return task;
}

const canManage = (actor: AuthClaims) => hasPermission(actor, 'MEETINGS_TASKS');

function assertCanSee(actor: AuthClaims, task: { assigneeId: string; createdById: string }) {
  if (canManage(actor) || task.assigneeId === actor.sub || task.createdById === actor.sub) return;
  throw forbidden();
}

async function assertAssignee(assigneeId: string) {
  const ok = await prisma.user.findFirst({
    where: { id: assigneeId, role: { in: ['ADMIN', 'STAFF', 'TEACHER'] }, isActive: true },
    select: { id: true },
  });
  if (!ok) throw badRequest('Tasks can only be assigned to active staff or teachers');
}

const completedAtFor = (status: TaskStatus | undefined, previous?: TaskStatus) =>
  status === undefined || status === previous ? undefined : status === 'DONE' ? new Date() : null;

export async function createTask(actor: AuthClaims, input: TaskInput) {
  await assertAssignee(input.assigneeId);
  const { dueDate, ...rest } = input;
  return prisma.task.create({
    data: {
      ...rest,
      dueDate: dueDate ? toDate(dueDate) : null,
      createdById: actor.sub,
      completedAt: input.status === 'DONE' ? new Date() : null,
    },
    include: taskInclude,
  });
}

/** Managers can edit everything; the assignee can only move the status. */
export async function updateTask(actor: AuthClaims, id: string, input: Partial<TaskInput>) {
  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) throw notFound('Task');
  if (!canManage(actor)) {
    if (existing.assigneeId !== actor.sub) throw forbidden();
    const keys = Object.keys(input).filter((k) => input[k as keyof TaskInput] !== undefined);
    if (keys.some((k) => k !== 'status')) throw forbidden('You can only change the status of a task assigned to you');
  }
  if (input.assigneeId) await assertAssignee(input.assigneeId);
  const { dueDate, ...rest } = input;
  return prisma.task.update({
    where: { id },
    data: {
      ...rest,
      ...(dueDate !== undefined && { dueDate: dueDate ? toDate(dueDate) : null }),
      completedAt: completedAtFor(input.status, existing.status),
    },
    include: taskInclude,
  });
}

export async function deleteTask(actor: AuthClaims, id: string) {
  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) throw notFound('Task');
  if (!canManage(actor) && existing.createdById !== actor.sub) throw forbidden();
  await prisma.task.delete({ where: { id } });
}

export async function addComment(actor: AuthClaims, taskId: string, body: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) throw notFound('Task');
  assertCanSee(actor, task);
  return prisma.taskComment.create({
    data: { taskId, authorId: actor.sub, body },
    include: { author: { select: userRefSelect } },
  });
}
