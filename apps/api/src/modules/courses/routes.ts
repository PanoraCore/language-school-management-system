import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import {
  CEFR_LEVELS,
  COURSE_STATUSES,
  courseCreateSchema,
  courseUpdateSchema,
  ENROLMENT_STATUSES,
  enrolSchema,
  idSchema,
  lessonCreateSchema,
  listQuerySchema,
  slotSchema,
} from '@lsms/shared';
import { parse } from '../../lib/errors';
import { authOf, requirePermission } from '../../middleware/auth';
import * as timetable from '../timetable/service';
import * as courses from './service';

export const coursesRouter = Router();

const listSchema = listQuerySchema.extend({
  status: z.enum(COURSE_STATUSES).optional(),
  level: z.enum(CEFR_LEVELS).optional(),
  teacherId: idSchema.optional(),
});

// Reading courses is needed by anyone scheduling, invoicing or managing students.
coursesRouter.get('/', async (req, res) => {
  const { status, level, teacherId, ...q } = parse(listSchema, req.query);
  res.json(await courses.listCourses(q, { status, level, teacherId }));
});

coursesRouter.get('/:id', async (req, res) => {
  res.json(await courses.getCourse(param(req, 'id')));
});

coursesRouter.post('/', requirePermission('COURSES'), async (req, res) => {
  res.status(201).json(await courses.createCourse(parse(courseCreateSchema, req.body), authOf(req).sub));
});

coursesRouter.patch('/:id', requirePermission('COURSES'), async (req, res) => {
  res.json(await courses.updateCourse(param(req, 'id'), parse(courseUpdateSchema, req.body), authOf(req).sub));
});

coursesRouter.delete('/:id', requirePermission('COURSES'), async (req, res) => {
  await courses.deleteCourse(param(req, 'id'));
  res.status(204).end();
});

// ─── Enrolments ───────────────────────────────────────────────────────────────

coursesRouter.post('/:id/enrolments', requirePermission('STUDENTS'), async (req, res) => {
  const { studentId } = parse(enrolSchema, req.body);
  res.status(201).json(await courses.enrolStudent(param(req, 'id'), studentId, authOf(req).sub));
});

coursesRouter.patch('/:id/enrolments/:studentId', requirePermission('STUDENTS'), async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(ENROLMENT_STATUSES) }), req.body);
  res.json(await courses.setEnrolmentStatus(param(req, 'id'), param(req, 'studentId'), status, authOf(req).sub));
});

// ─── Weekly slots & one-off lessons ───────────────────────────────────────────

coursesRouter.get('/:id/slots', async (req, res) => {
  res.json(await timetable.listSlots(param(req, 'id')));
});

coursesRouter.post('/:id/slots', requirePermission('TIMETABLE'), async (req, res) => {
  res.status(201).json(await timetable.createSlot(param(req, 'id'), parse(slotSchema, req.body)));
});

coursesRouter.put('/:id/slots/:slotId', requirePermission('TIMETABLE'), async (req, res) => {
  res.json(await timetable.updateSlot(param(req, 'id'), param(req, 'slotId'), parse(slotSchema, req.body)));
});

coursesRouter.delete('/:id/slots/:slotId', requirePermission('TIMETABLE'), async (req, res) => {
  await timetable.deleteSlot(param(req, 'id'), param(req, 'slotId'));
  res.status(204).end();
});

coursesRouter.post('/:id/lessons', requirePermission('TIMETABLE'), async (req, res) => {
  res.status(201).json(await timetable.createLesson(param(req, 'id'), parse(lessonCreateSchema, req.body)));
});
