import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import {
  idSchema,
  listQuerySchema,
  queryBool,
  TASK_PRIORITIES,
  TASK_STATUSES,
  taskCommentSchema,
  taskSchema,
  taskStatusSchema,
  taskUpdateSchema,
} from '@lsms/shared';
import { parse } from '../../lib/errors';
import { authOf, requirePermission } from '../../middleware/auth';
import * as tasks from './service';

const listSchema = listQuerySchema.extend({
  assigneeId: idSchema.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  open: queryBool.optional(),
});

/** Office: all tasks, assign work to anyone. */
export const adminTasksRouter = Router();
adminTasksRouter.use(requirePermission('MEETINGS_TASKS'));

adminTasksRouter.get('/', async (req, res) => {
  const { assigneeId, status, priority, open, ...q } = parse(listSchema, req.query);
  res.json(await tasks.listTasks(q, { assigneeId, status, priority, open }));
});

adminTasksRouter.post('/', async (req, res) => {
  res.status(201).json(await tasks.createTask(authOf(req), parse(taskSchema, req.body)));
});

adminTasksRouter.patch('/:id', async (req, res) => {
  res.json(await tasks.updateTask(authOf(req), param(req, 'id'), parse(taskUpdateSchema, req.body)));
});

adminTasksRouter.delete('/:id', async (req, res) => {
  await tasks.deleteTask(authOf(req), param(req, 'id'));
  res.status(204).end();
});

/** Any employee: tasks assigned to me. */
export const myTasksRouter = Router();

myTasksRouter.get('/', async (req, res) => {
  const { status, priority, open, ...q } = parse(listSchema.omit({ assigneeId: true }), req.query);
  res.json(await tasks.listTasks(q, { assigneeId: authOf(req).sub, status, priority, open }));
});

myTasksRouter.get('/:id', async (req, res) => {
  res.json(await tasks.getTask(authOf(req), param(req, 'id')));
});

myTasksRouter.patch('/:id/status', async (req, res) => {
  const { status } = parse(taskStatusSchema, req.body);
  res.json(await tasks.updateTask(authOf(req), param(req, 'id'), { status }));
});

myTasksRouter.post('/:id/comments', async (req, res) => {
  const { body } = parse(taskCommentSchema, req.body);
  res.status(201).json(await tasks.addComment(authOf(req), param(req, 'id'), body));
});
