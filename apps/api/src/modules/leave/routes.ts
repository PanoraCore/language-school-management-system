import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import { idSchema, isoDate, LEAVE_STATUSES, leaveRequestSchema, leaveReviewSchema } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { authOf, requirePermission } from '../../middleware/auth';
import * as leave from './service';

const listSchema = z.object({
  employeeId: idSchema.optional(),
  status: z.enum(LEAVE_STATUSES).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

/** Office: staff absence overview, approvals, recording leave for others. */
export const adminLeaveRouter = Router();
adminLeaveRouter.use(requirePermission('MEETINGS_TASKS'));

adminLeaveRouter.get('/', async (req, res) => {
  res.json(await leave.listLeave(parse(listSchema, req.query)));
});

adminLeaveRouter.post('/', async (req, res) => {
  res.status(201).json(await leave.requestLeave(authOf(req), parse(leaveRequestSchema, req.body)));
});

adminLeaveRouter.post('/:id/review', async (req, res) => {
  const { status } = parse(leaveReviewSchema, req.body);
  res.json(await leave.reviewLeave(authOf(req), param(req, 'id'), status));
});

adminLeaveRouter.delete('/:id', async (req, res) => {
  await leave.deleteLeave(authOf(req), param(req, 'id'));
  res.status(204).end();
});

/** Any employee: my own leave. */
export const myLeaveRouter = Router();

myLeaveRouter.get('/', async (req, res) => {
  const f = parse(listSchema.omit({ employeeId: true }), req.query);
  res.json(await leave.listLeave({ ...f, employeeId: authOf(req).sub }));
});

myLeaveRouter.post('/', async (req, res) => {
  const input = parse(leaveRequestSchema, req.body);
  res.status(201).json(await leave.requestLeave(authOf(req), { ...input, employeeId: undefined }));
});

myLeaveRouter.delete('/:id', async (req, res) => {
  await leave.deleteLeave(authOf(req), param(req, 'id'));
  res.status(204).end();
});
