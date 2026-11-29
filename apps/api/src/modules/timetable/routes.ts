import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import { dateRangeQuerySchema, holidaySchema, idSchema, isoDate, lessonUpdateSchema, queryBool, roomSchema } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { requirePermission } from '../../middleware/auth';
import * as timetable from './service';

export const timetableRouter = Router();

// ─── Lessons (the timetable grid) ─────────────────────────────────────────────

const lessonQuery = dateRangeQuerySchema.extend({
  courseId: idSchema.optional(),
  teacherId: idSchema.optional(),
  roomId: idSchema.optional(),
  includeCancelled: queryBool.optional(),
});

timetableRouter.get('/lessons', async (req, res) => {
  res.json(await timetable.listLessons(parse(lessonQuery, req.query)));
});

timetableRouter.patch('/lessons/:id', requirePermission('TIMETABLE'), async (req, res) => {
  res.json(await timetable.updateLesson(param(req, 'id'), parse(lessonUpdateSchema, req.body)));
});

timetableRouter.delete('/lessons/:id', requirePermission('TIMETABLE'), async (req, res) => {
  await timetable.deleteLesson(param(req, 'id'));
  res.status(204).end();
});

// ─── Holidays ─────────────────────────────────────────────────────────────────

timetableRouter.get('/holidays', async (req, res) => {
  const { from } = parse(z.object({ from: isoDate.optional() }), req.query);
  res.json(await timetable.listHolidays(from));
});

timetableRouter.post('/holidays', requirePermission('TIMETABLE'), async (req, res) => {
  res.status(201).json(await timetable.createHoliday(parse(holidaySchema, req.body)));
});

timetableRouter.delete('/holidays/:id', requirePermission('TIMETABLE'), async (req, res) => {
  res.json(await timetable.deleteHoliday(param(req, 'id')));
});

// ─── Rooms ────────────────────────────────────────────────────────────────────

timetableRouter.get('/rooms', async (_req, res) => {
  res.json(await prisma.room.findMany({ orderBy: { name: 'asc' } }));
});

timetableRouter.post('/rooms', requirePermission('TIMETABLE'), async (req, res) => {
  res.status(201).json(await prisma.room.create({ data: parse(roomSchema, req.body) }));
});

timetableRouter.put('/rooms/:id', requirePermission('TIMETABLE'), async (req, res) => {
  res.json(await prisma.room.update({ where: { id: param(req, 'id') }, data: parse(roomSchema, req.body) }));
});

timetableRouter.delete('/rooms/:id', requirePermission('TIMETABLE'), async (req, res) => {
  await prisma.room.delete({ where: { id: param(req, 'id') } });
  res.status(204).end();
});
