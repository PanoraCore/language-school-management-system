import { describe, expect, it } from 'vitest';
import { addDays, todayIso } from '../../lib/dates';
import { prisma } from '../../lib/prisma';
import { makeUser } from '../../test/factories';

describe('finance', () => {
  it('numbers invoices with the school prefix, computes VAT and tracks payments to PAID', async () => {
    const finance = await makeUser('STAFF', { permissions: ['FINANCE'] });
    const student = await makeUser('STUDENT');
    await prisma.school.upsert({ where: { id: 1 }, create: { id: 1, invoicePrefix: 'RLS-' }, update: { invoicePrefix: 'RLS-' } });

    const created = await finance.post('/api/v1/admin/finance/invoices').send({
      studentId: student.id,
      lines: [
        { description: 'Tuition', quantity: 1, unitPrice: 1000, vatRate: 0 },
        { description: 'Registration', quantity: 1, unitPrice: 50, vatRate: 20 },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.body.number).toBe('RLS-0001');
    expect(created.body).toMatchObject({ subtotal: 1050, vatTotal: 10, total: 1060, status: 'ISSUED', balance: 1060 });

    const pay = (amount: number) =>
      finance.post('/api/v1/admin/finance/payments').send({ invoiceId: created.body.id, amount, date: todayIso() });
    const p1 = await pay(500);
    expect(p1.status).toBe(201);
    expect(p1.body.reference).toBe('PAY-0001');
    expect(p1.body.studentId).toBe(student.id); // taken from the invoice

    let inv = await finance.get(`/api/v1/admin/finance/invoices/${created.body.id}`);
    expect(inv.body).toMatchObject({ status: 'PARTIALLY_PAID', amountPaid: 500, balance: 560 });

    const p2 = await pay(560);
    inv = await finance.get(`/api/v1/admin/finance/invoices/${created.body.id}`);
    expect(inv.body).toMatchObject({ status: 'PAID', balance: 0 });

    // removing a payment re-opens the invoice
    await finance.del(`/api/v1/admin/finance/payments/${p2.body.id}`);
    inv = await finance.get(`/api/v1/admin/finance/invoices/${created.body.id}`);
    expect(inv.body.status).toBe('PARTIALLY_PAID');

    // can't void with payments, can't delete once issued
    expect((await finance.patch(`/api/v1/admin/finance/invoices/${created.body.id}`).send({ action: 'VOID' })).status).toBe(409);
    expect((await finance.del(`/api/v1/admin/finance/invoices/${created.body.id}`)).status).toBe(409);
  });

  it('never reuses a reference number after a delete', async () => {
    const finance = await makeUser('STAFF', { permissions: ['FINANCE'] });
    const mk = () =>
      finance.post('/api/v1/admin/finance/expenses').send({ supplier: 'Acme', amount: 10, date: todayIso() });
    const a = await mk();
    await finance.del(`/api/v1/admin/finance/expenses/${a.body.id}`);
    const b = await mk();
    expect(b.body.reference).not.toBe(a.body.reference);
  });

  it('only allows line edits while an invoice is a draft', async () => {
    const finance = await makeUser('STAFF', { permissions: ['FINANCE'] });
    const student = await makeUser('STUDENT');
    const draft = await finance.post('/api/v1/admin/finance/invoices').send({
      studentId: student.id,
      issue: false,
      lines: [{ description: 'A', quantity: 2, unitPrice: 10 }],
    });
    expect(draft.body.status).toBe('DRAFT');
    const url = `/api/v1/admin/finance/invoices/${draft.body.id}`;
    const edited = await finance.patch(url).send({ lines: [{ description: 'B', quantity: 3, unitPrice: 10 }] });
    expect(edited.body.total).toBe(30);
    expect((await finance.patch(url).send({ action: 'ISSUE' })).body.status).toBe('ISSUED');
    expect((await finance.patch(url).send({ lines: [{ description: 'C', quantity: 1, unitPrice: 1 }] })).status).toBe(409);
  });

  it('marks unpaid invoices overdue after their due date', async () => {
    const finance = await makeUser('STAFF', { permissions: ['FINANCE'] });
    const student = await makeUser('STUDENT');
    const created = await finance.post('/api/v1/admin/finance/invoices').send({
      studentId: student.id,
      issueDate: addDays(todayIso(), -40),
      dueDate: addDays(todayIso(), -10),
      lines: [{ description: 'Old', quantity: 1, unitPrice: 100 }],
    });
    expect(created.body.status).toBe('OVERDUE');
    const summary = await finance.get(`/api/v1/admin/finance/summary?from=${addDays(todayIso(), -60)}&to=${todayIso()}`);
    expect(summary.body.overdue).toBe(100);
    expect(summary.body.monthly).toHaveLength(12);
  });
});
