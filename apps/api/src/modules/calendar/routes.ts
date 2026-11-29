import { param } from '../../lib/http';
import { Router } from 'express';
import { calendarEventSchema, dateRangeQuerySchema } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { authOf, requirePermission } from '../../middleware/auth';
import * as calendar from './service';

/** Everyone: events visible to me. */
export const calendarRouter = Router();

calendarRouter.get('/', async (req, res) => {
  const { from, to } = parse(dateRangeQuerySchema, req.query);
  res.json(await calendar.listVisibleEvents(authOf(req), from, to));
});

/** Office: manage events. */
export const adminCalendarRouter = Router();
adminCalendarRouter.use(requirePermission('TIMETABLE'));

adminCalendarRouter.post('/', async (req, res) => {
  res.status(201).json(await calendar.createEvent(authOf(req).sub, parse(calendarEventSchema, req.body)));
});

adminCalendarRouter.put('/:id', async (req, res) => {
  res.json(await calendar.updateEvent(param(req, 'id'), parse(calendarEventSchema, req.body)));
});

adminCalendarRouter.delete('/:id', async (req, res) => {
  await calendar.deleteEvent(param(req, 'id'));
  res.status(204).end();
});
