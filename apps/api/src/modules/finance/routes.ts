import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import {
  dateRangeQuerySchema,
  expenseSchema,
  expenseUpdateSchema,
  idSchema,
  incomeSchema,
  incomeUpdateSchema,
  INVOICE_STATUSES,
  invoiceCreateSchema,
  invoiceUpdateSchema,
  isoDate,
  listQuerySchema,
  paymentSchema,
  paymentUpdateSchema,
} from '@lsms/shared';
import { badRequest, parse } from '../../lib/errors';
import { discardUploads, requestFiles, uploader } from '../../lib/files';
import { authOf, requirePermission } from '../../middleware/auth';
import * as finance from './service';

export const financeRouter = Router();
financeRouter.use(requirePermission('FINANCE'));

const periodSchema = z.object({ from: isoDate.optional(), to: isoDate.optional() });

financeRouter.get('/summary', async (req, res) => {
  const { from, to } = parse(dateRangeQuerySchema, req.query);
  res.json(await finance.financeSummary(from, to));
});

// ─── Invoices ─────────────────────────────────────────────────────────────────

const invoiceList = listQuerySchema.merge(periodSchema).extend({
  status: z.enum(INVOICE_STATUSES).optional(),
  studentId: idSchema.optional(),
});

financeRouter.get('/invoices', async (req, res) => {
  const { status, studentId, from, to, ...q } = parse(invoiceList, req.query);
  res.json(await finance.listInvoices(q, { status, studentId, from, to }));
});

financeRouter.post('/invoices', async (req, res) => {
  res.status(201).json(await finance.createInvoice(parse(invoiceCreateSchema, req.body)));
});

financeRouter.get('/invoices/:id', async (req, res) => {
  res.json(await finance.getInvoice(param(req, 'id')));
});

financeRouter.patch('/invoices/:id', async (req, res) => {
  res.json(await finance.updateInvoice(param(req, 'id'), parse(invoiceUpdateSchema, req.body)));
});

financeRouter.delete('/invoices/:id', async (req, res) => {
  await finance.deleteInvoice(param(req, 'id'));
  res.status(204).end();
});

// ─── Payments ─────────────────────────────────────────────────────────────────

const paymentList = listQuerySchema.merge(periodSchema).extend({
  studentId: idSchema.optional(),
  invoiceId: idSchema.optional(),
});

financeRouter.get('/payments', async (req, res) => {
  const { studentId, invoiceId, from, to, ...q } = parse(paymentList, req.query);
  res.json(await finance.listPayments({ ...q, order: q.order }, { studentId, invoiceId, from, to }));
});

financeRouter.post('/payments', async (req, res) => {
  res.status(201).json(await finance.createPayment(parse(paymentSchema, req.body)));
});

financeRouter.patch('/payments/:id', async (req, res) => {
  res.json(await finance.updatePayment(param(req, 'id'), parse(paymentUpdateSchema, req.body)));
});

financeRouter.delete('/payments/:id', async (req, res) => {
  await finance.deletePayment(param(req, 'id'));
  res.status(204).end();
});

// ─── Income ───────────────────────────────────────────────────────────────────

financeRouter.get('/income', async (req, res) => {
  const { from, to, ...q } = parse(listQuerySchema.merge(periodSchema), req.query);
  res.json(await finance.listIncome(q, { from, to }));
});

financeRouter.post('/income', async (req, res) => {
  res.status(201).json(await finance.createIncome(parse(incomeSchema, req.body)));
});

financeRouter.patch('/income/:id', async (req, res) => {
  res.json(await finance.updateIncome(param(req, 'id'), parse(incomeUpdateSchema, req.body)));
});

financeRouter.delete('/income/:id', async (req, res) => {
  await finance.deleteIncome(param(req, 'id'));
  res.status(204).end();
});

// ─── Expenses ─────────────────────────────────────────────────────────────────

financeRouter.get('/expenses', async (req, res) => {
  const { from, to, ...q } = parse(listQuerySchema.merge(periodSchema), req.query);
  res.json(await finance.listExpenses(q, { from, to }));
});

financeRouter.post('/expenses', async (req, res) => {
  res.status(201).json(await finance.createExpense(parse(expenseSchema, req.body)));
});

financeRouter.patch('/expenses/:id', async (req, res) => {
  res.json(await finance.updateExpense(param(req, 'id'), parse(expenseUpdateSchema, req.body)));
});

financeRouter.delete('/expenses/:id', async (req, res) => {
  await finance.deleteExpense(param(req, 'id'));
  res.status(204).end();
});

financeRouter.post('/expenses/:id/files', uploader('document').array('files', 10), async (req, res) => {
  const files = requestFiles(req);
  if (files.length === 0) throw badRequest('Choose at least one file');
  try {
    res.status(201).json(await finance.addExpenseFiles(param(req, 'id'), files, authOf(req).sub));
  } catch (err) {
    await discardUploads(files);
    throw err;
  }
});

financeRouter.delete('/expenses/:id/files/:fileId', async (req, res) => {
  await finance.removeExpenseFile(param(req, 'id'), param(req, 'fileId'));
  res.status(204).end();
});
