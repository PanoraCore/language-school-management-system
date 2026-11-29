import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClaims } from '../../lib/tokens';
import { prismaMock, resetPrismaMock } from '../../test/prisma-mock';

vi.mock('../../lib/prisma', async () => (await import('../../test/prisma-mock')).prismaModule);

const { createEmployee, deactivateEmployee, updateEmployee } = await import('./service');

const admin: AuthClaims = { sub: 'admin', role: 'ADMIN', permissions: [] };
const staff: AuthClaims = { sub: 'staff', role: 'STAFF', permissions: ['EMPLOYEES'] };
const base = { firstName: 'A', lastName: 'B', email: 'a@b.com', password: 'Password1', permissions: [] as never[] };

beforeEach(() => resetPrismaMock());

describe('employee privilege rules', () => {
  it('stops STAFF creating an ADMIN', async () => {
    await expect(createEmployee(staff, { ...base, role: 'ADMIN' })).rejects.toMatchObject({ status: 403 });
  });

  it('stops STAFF granting permissions', async () => {
    await expect(createEmployee(staff, { ...base, role: 'STAFF', permissions: ['FINANCE'] })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('lets STAFF with EMPLOYEES create a teacher', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.$queryRaw.mockResolvedValue([{ value: 3 }] as never);
    prismaMock.user.create.mockResolvedValue({ id: 'new' } as never);
    await expect(createEmployee(staff, { ...base, role: 'TEACHER' })).resolves.toEqual({ id: 'new' });
    const data = prismaMock.user.create.mock.calls[0][0].data as { employeeProfile: { create: { staffNumber: string } } };
    expect(data.employeeProfile.create.staffNumber).toBe('STF-0003');
  });

  it('stops STAFF editing an ADMIN', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'x', role: 'ADMIN' } as never);
    await expect(updateEmployee(staff, 'x', { phone: '1' })).rejects.toMatchObject({ status: 403 });
  });

  it('stops anyone changing their own role or deactivating themselves', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'admin', role: 'ADMIN' } as never);
    await expect(updateEmployee(admin, 'admin', { role: 'STAFF' })).rejects.toMatchObject({ status: 400 });
    await expect(deactivateEmployee(admin, 'admin')).rejects.toMatchObject({ status: 400 });
  });

  it("won't change a teacher's role while they still teach courses", async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 't', role: 'TEACHER' } as never);
    prismaMock.courseTeacher.count.mockResolvedValue(2);
    await expect(updateEmployee(admin, 't', { role: 'STAFF' })).rejects.toMatchObject({ status: 409 });
  });
});
