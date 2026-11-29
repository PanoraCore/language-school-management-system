import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import { EMPLOYEE_ROLES, employeeCreateSchema, employeeUpdateSchema, listQuerySchema, queryBool } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { authOf, requirePermission } from '../../middleware/auth';
import { personFileRoutes } from '../people/routes';
import * as employees from './service';

export const employeesRouter = Router();
employeesRouter.use(requirePermission('EMPLOYEES'));

const listSchema = listQuerySchema.extend({
  role: z.enum(EMPLOYEE_ROLES).optional(),
  department: z.string().max(100).optional(),
  active: queryBool.optional(),
});

employeesRouter.get('/', async (req, res) => {
  const { role, department, active, ...q } = parse(listSchema, req.query);
  res.json(await employees.listEmployees(q, { role, department, active }));
});

employeesRouter.post('/', async (req, res) => {
  const { id } = await employees.createEmployee(authOf(req), parse(employeeCreateSchema, req.body));
  res.status(201).json(await employees.getEmployee(id));
});

employeesRouter.get('/:id', async (req, res) => {
  res.json(await employees.getEmployee(param(req, 'id')));
});

employeesRouter.patch('/:id', async (req, res) => {
  res.json(await employees.updateEmployee(authOf(req), param(req, 'id'), parse(employeeUpdateSchema, req.body)));
});

employeesRouter.delete('/:id', async (req, res) => {
  await employees.deactivateEmployee(authOf(req), param(req, 'id'));
  res.status(204).end();
});

employeesRouter.use(personFileRoutes(employees.ensureEmployee));
