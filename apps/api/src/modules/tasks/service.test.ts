import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClaims } from '../../lib/tokens';
import { prismaMock, resetPrismaMock } from '../../test/prisma-mock';

vi.mock('../../lib/prisma', async () => (await import('../../test/prisma-mock')).prismaModule);

const { updateTask, getTask } = await import('./service');

const manager: AuthClaims = { sub: 'm', role: 'STAFF', permissions: ['MEETINGS_TASKS'] };
const assignee: AuthClaims = { sub: 'a', role: 'TEACHER', permissions: [] };
const stranger: AuthClaims = { sub: 's', role: 'TEACHER', permissions: [] };
const task = { id: 't1', assigneeId: 'a', createdById: 'm', status: 'TODO' };

beforeEach(() => {
  resetPrismaMock();
  prismaMock.task.findUnique.mockResolvedValue(task as never);
  prismaMock.task.update.mockImplementation((async (args: { data: unknown }) => ({ ...task, ...(args.data as object) })) as never);
});

describe('task permissions', () => {
  it('lets the assignee move the status and stamps completion', async () => {
    await updateTask(assignee, 't1', { status: 'DONE' });
    const data = prismaMock.task.update.mock.calls[0][0].data as { completedAt: Date };
    expect(data.completedAt).toBeInstanceOf(Date);
  });

  it('clears completedAt when a task is reopened', async () => {
    prismaMock.task.findUnique.mockResolvedValue({ ...task, status: 'DONE' } as never);
    await updateTask(assignee, 't1', { status: 'IN_PROGRESS' });
    expect((prismaMock.task.update.mock.calls[0][0].data as { completedAt: null }).completedAt).toBeNull();
  });

  it('stops the assignee editing anything but the status', async () => {
    await expect(updateTask(assignee, 't1', { title: 'New title' })).rejects.toMatchObject({ status: 403 });
  });

  it("stops other employees touching someone else's task", async () => {
    await expect(updateTask(stranger, 't1', { status: 'DONE' })).rejects.toMatchObject({ status: 403 });
    prismaMock.task.findUnique.mockResolvedValue({ ...task, comments: [] } as never);
    await expect(getTask(stranger, 't1')).rejects.toMatchObject({ status: 403 });
  });

  it('lets managers edit everything', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'x' } as never);
    await expect(updateTask(manager, 't1', { title: 'Renamed', assigneeId: 'x' })).resolves.toMatchObject({ title: 'Renamed' });
  });
});
