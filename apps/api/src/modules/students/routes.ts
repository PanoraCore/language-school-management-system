import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import { CEFR_LEVELS, idSchema, listQuerySchema, queryBool, studentCreateSchema, studentUpdateSchema } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { requirePermission } from '../../middleware/auth';
import { personFileRoutes } from '../people/routes';
import { studentAttendance } from '../attendance/service';
import { studentGrades } from '../grades/service';
import * as students from './service';

export const studentsRouter = Router();
studentsRouter.use(requirePermission('STUDENTS'));

const listSchema = listQuerySchema.extend({
  courseId: idSchema.optional(),
  level: z.enum(CEFR_LEVELS).optional(),
  active: queryBool.optional(),
});

studentsRouter.get('/', async (req, res) => {
  const { courseId, level, active, ...q } = parse(listSchema, req.query);
  res.json(await students.listStudents(q, { courseId, level, active }));
});

studentsRouter.post('/', async (req, res) => {
  const { id } = await students.createStudent(parse(studentCreateSchema, req.body));
  res.status(201).json(await students.getStudent(id));
});

studentsRouter.get('/:id', async (req, res) => {
  res.json(await students.getStudent(param(req, 'id')));
});

studentsRouter.patch('/:id', async (req, res) => {
  res.json(await students.updateStudent(param(req, 'id'), parse(studentUpdateSchema, req.body)));
});

studentsRouter.delete('/:id', async (req, res) => {
  await students.deactivateStudent(param(req, 'id'));
  res.status(204).end();
});

studentsRouter.use(personFileRoutes(students.ensureStudent));

// Academic record (staff see unpublished grades too)
studentsRouter.get('/:id/attendance', async (req, res) => {
  await students.ensureStudent(param(req, 'id'));
  res.json(await studentAttendance(param(req, 'id')));
});

studentsRouter.get('/:id/grades', async (req, res) => {
  await students.ensureStudent(param(req, 'id'));
  res.json(await studentGrades(param(req, 'id'), { publishedOnly: false }));
});
