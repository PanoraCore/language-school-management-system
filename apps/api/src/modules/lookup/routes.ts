import { Router } from 'express';
import { z } from 'zod';
import { EMPLOYEE_ROLES } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { contains } from '../../lib/list';
import { prisma } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';

/**
 * Small unpaginated option lists for dropdowns and pickers in the admin portal,
 * available to every office user regardless of permissions (names only, no sensitive data).
 */
export const lookupRouter = Router();

const searchSchema = z.object({ search: z.string().trim().max(100).optional() });
const nameSearch = (search?: string) =>
  search ? { OR: [{ firstName: contains(search) }, { lastName: contains(search) }, { email: contains(search) }] } : {};

lookupRouter.get('/employees', async (req, res) => {
  const { search, role } = parse(searchSchema.extend({ role: z.enum(EMPLOYEE_ROLES).optional() }), req.query);
  res.json(
    await prisma.user.findMany({
      where: { role: role ?? { in: [...EMPLOYEE_ROLES] }, isActive: true, ...nameSearch(search) },
      select: { ...userRefSelect, email: true, employeeProfile: { select: { jobTitle: true, specialization: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 500,
    }),
  );
});

lookupRouter.get('/students', async (req, res) => {
  const { search } = parse(searchSchema, req.query);
  res.json(
    await prisma.user.findMany({
      where: { role: 'STUDENT', isActive: true, ...nameSearch(search) },
      select: { ...userRefSelect, email: true, studentProfile: { select: { studentNumber: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 500,
    }),
  );
});

lookupRouter.get('/courses', async (_req, res) => {
  res.json(
    await prisma.course.findMany({
      where: { status: { not: 'ARCHIVED' } },
      select: { id: true, code: true, name: true, level: true, status: true, price: true },
      orderBy: { name: 'asc' },
    }),
  );
});

lookupRouter.get('/rooms', async (_req, res) => {
  res.json(await prisma.room.findMany({ select: { id: true, name: true, capacity: true }, orderBy: { name: 'asc' } }));
});
