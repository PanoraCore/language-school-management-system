import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClaims } from '../../lib/tokens';
import { prismaMock, resetPrismaMock } from '../../test/prisma-mock';

vi.mock('../../lib/prisma', async () => (await import('../../test/prisma-mock')).prismaModule);

const { deleteLeave, requestLeave, reviewLeave } = await import('./service');

const teacher: AuthClaims = { sub: 't', role: 'TEACHER', permissions: [] };
const manager: AuthClaims = { sub: 'm', role: 'STAFF', permissions: ['MEETINGS_TASKS'] };
const input = { type: 'ANNUAL' as const, startDate: '2026-10-01', endDate: '2026-10-03' };

beforeEach(() => {
  resetPrismaMock();
  prismaMock.user.findFirst.mockResolvedValue({ id: 't' } as never);
  prismaMock.leaveRequest.findFirst.mockResolvedValue(null);
  prismaMock.leaveRequest.create.mockImplementation((async (a: { data: unknown }) => a.data) as never);
});

describe('leave requests', () => {
  it('creates a PENDING request for yourself', async () => {
    const created = (await requestLeave(teacher, input)) as unknown as { status?: string; employeeId: string };
    expect(created.employeeId).toBe('t');
    expect(created.status).toBeUndefined(); // database default PENDING
  });

  it('stops employees requesting leave for someone else', async () => {
    await expect(requestLeave(teacher, { ...input, employeeId: 'other' })).rejects.toMatchObject({ status: 403 });
  });

  it('auto-approves leave a manager records on behalf of someone', async () => {
    const created = (await requestLeave(manager, { ...input, employeeId: 't' })) as unknown as { status: string; reviewedById: string };
    expect(created).toMatchObject({ status: 'APPROVED', reviewedById: 'm' });
  });

  it('rejects overlapping requests', async () => {
    prismaMock.leaveRequest.findFirst.mockResolvedValue({ id: 'existing' } as never);
    await expect(requestLeave(teacher, input)).rejects.toMatchObject({ status: 409 });
  });

  it('stops managers approving their own leave', async () => {
    prismaMock.leaveRequest.findUnique.mockResolvedValue({ id: 'l', employeeId: 'm' } as never);
    await expect(reviewLeave(manager, 'l', 'APPROVED')).rejects.toMatchObject({ status: 403 });
  });

  it('lets employees withdraw only their own pending requests', async () => {
    prismaMock.leaveRequest.findUnique.mockResolvedValue({ id: 'l', employeeId: 't', status: 'APPROVED' } as never);
    await expect(deleteLeave(teacher, 'l')).rejects.toMatchObject({ status: 403 });
    prismaMock.leaveRequest.findUnique.mockResolvedValue({ id: 'l', employeeId: 't', status: 'PENDING' } as never);
    await expect(deleteLeave(teacher, 'l')).resolves.toBeUndefined();
  });
});
