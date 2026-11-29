import { param } from '../../lib/http';
import { Router } from 'express';
import { dateRangeQuerySchema, idSchema, meetingResponseSchema, meetingSchema } from '@lsms/shared';
import { forbidden, parse } from '../../lib/errors';
import { authOf, hasPermission, requirePermission } from '../../middleware/auth';
import * as meetings from './service';

/** Office: every meeting in the school, plus create/edit. */
export const adminMeetingsRouter = Router();
adminMeetingsRouter.use(requirePermission('MEETINGS_TASKS'));

adminMeetingsRouter.get('/', async (req, res) => {
  const q = parse(dateRangeQuerySchema.extend({ userId: idSchema.optional() }), req.query);
  res.json(await meetings.listMeetings(q));
});

adminMeetingsRouter.post('/', async (req, res) => {
  res.status(201).json(await meetings.createMeeting(authOf(req), parse(meetingSchema, req.body)));
});

adminMeetingsRouter.put('/:id', async (req, res) => {
  res.json(await meetings.updateMeeting(authOf(req), param(req, 'id'), parse(meetingSchema, req.body)));
});

adminMeetingsRouter.delete('/:id', async (req, res) => {
  await meetings.deleteMeeting(authOf(req), param(req, 'id'));
  res.status(204).end();
});

/** Any employee: meetings I organise or am invited to. */
export const myMeetingsRouter = Router();

myMeetingsRouter.get('/', async (req, res) => {
  const q = parse(dateRangeQuerySchema, req.query);
  res.json(await meetings.listMeetings({ ...q, userId: authOf(req).sub }));
});

myMeetingsRouter.get('/:id', async (req, res) => {
  const meeting = await meetings.getMeeting(param(req, 'id'));
  const me = authOf(req);
  const involved = meeting.organizer.id === me.sub || meeting.attendees.some((a) => a.user.id === me.sub);
  if (!involved && !hasPermission(me, 'MEETINGS_TASKS')) throw forbidden();
  res.json(meeting);
});

myMeetingsRouter.post('/:id/response', async (req, res) => {
  const { response } = parse(meetingResponseSchema, req.body);
  res.json(await meetings.respondToMeeting(authOf(req).sub, param(req, 'id'), response));
});
