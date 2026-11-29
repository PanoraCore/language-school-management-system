import { Router } from 'express';
import { schoolSchema } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { requirePermission } from '../../middleware/auth';

/** The school row is a singleton (id = 1), created on first read. */
export const getSchool = () => prisma.school.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });

export const schoolRouter = Router();

// Every office user can read school details (they appear on invoices).
schoolRouter.get('/', async (_req, res) => {
  res.json(await getSchool());
});

schoolRouter.put('/', requirePermission('SCHOOL_SETTINGS'), async (req, res) => {
  const data = parse(schoolSchema, req.body);
  res.json(await prisma.school.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }));
});
