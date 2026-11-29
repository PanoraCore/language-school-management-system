import {
  deriveInvoiceStatus,
  type ExpenseInput,
  type IncomeInput,
  type InvoiceCreateInput,
  type InvoiceLineInput,
  type InvoiceStatus,
  type InvoiceUpdateInput,
  invoiceTotals,
  type ListQuery,
  type PaymentInput,
  roundMoney,
} from '@lsms/shared';
import { nextInvoiceNumber, nextReference } from '../../lib/counters';
import { addDays, isoDay, toDate, todayIso } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { removeStoredFile, saveFileAsset } from '../../lib/files';
import { contains, pageArgs, paginated, sortArgs } from '../../lib/list';
import { type Prisma, prisma, type Tx } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { fileSummarySelect } from '../people/files';
import { getSchool } from '../school/routes';

const studentRef = { select: { ...userRefSelect, email: true, studentProfile: { select: { studentNumber: true } } } };

// ─── Invoices ─────────────────────────────────────────────────────────────────

/** Moves unpaid invoices past their due date to OVERDUE (cheap, run before reads). */
export async function refreshOverdue(db: Tx | typeof prisma = prisma) {
  await db.invoice.updateMany({
    where: { status: { in: ['ISSUED', 'PARTIALLY_PAID'] }, dueDate: { lt: toDate(todayIso()) } },
    data: { status: 'OVERDUE' },
  });
}

/** Recomputes an invoice's status from its completed payments. */
export async function recalcInvoice(tx: Tx, invoiceId: string) {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const paid = await tx.payment.aggregate({ where: { invoiceId, status: 'COMPLETED' }, _sum: { amount: true } });
  const status = deriveInvoiceStatus({
    current: invoice.status,
    total: invoice.total.toNumber(),
    paid: paid._sum.amount?.toNumber() ?? 0,
    dueDate: invoice.dueDate ? isoDay(invoice.dueDate) : null,
    today: todayIso(),
  });
  if (status !== invoice.status) await tx.invoice.update({ where: { id: invoiceId }, data: { status } });
}

function linesData(lines: InvoiceLineInput[]) {
  const totals = invoiceTotals(lines);
  return {
    totals: { subtotal: totals.subtotal, vatTotal: totals.vatTotal, total: totals.total },
    lines: lines.map((l, i) => ({
      description: l.description,
      courseId: l.courseId ?? null,
      placementId: l.placementId ?? null,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      vatRate: l.vatRate,
      lineTotal: totals.lines[i].total,
      sortOrder: i,
    })),
  };
}

async function withPaid<T extends { id: string; total: Prisma.Decimal }>(invoices: T[]) {
  if (invoices.length === 0) return [];
  const sums = await prisma.payment.groupBy({
    by: ['invoiceId'],
    where: { invoiceId: { in: invoices.map((i) => i.id) }, status: 'COMPLETED' },
    _sum: { amount: true },
  });
  const paid = new Map(sums.map((s) => [s.invoiceId, s._sum.amount?.toNumber() ?? 0]));
  return invoices.map((inv) => {
    const amountPaid = paid.get(inv.id) ?? 0;
    return { ...inv, amountPaid, balance: roundMoney(inv.total.toNumber() - amountPaid) };
  });
}

export interface InvoiceFilters {
  status?: InvoiceStatus;
  studentId?: string;
  from?: string;
  to?: string;
}

export async function listInvoices(q: ListQuery, f: InvoiceFilters) {
  await refreshOverdue();
  const where: Prisma.InvoiceWhereInput = {
    ...(f.status && { status: f.status }),
    ...(f.studentId && { studentId: f.studentId }),
    ...((f.from || f.to) && {
      issueDate: { ...(f.from && { gte: toDate(f.from) }), ...(f.to && { lte: toDate(f.to) }) },
    }),
    ...(q.search && {
      OR: [
        { number: contains(q.search) },
        { student: { firstName: contains(q.search) } },
        { student: { lastName: contains(q.search) } },
        { notes: contains(q.search) },
      ],
    }),
  };
  const orderBy = sortArgs<Prisma.InvoiceOrderByWithRelationInput>(
    q,
    {
      number: (o) => ({ number: o }),
      issueDate: (o) => ({ issueDate: o }),
      dueDate: (o) => ({ dueDate: o }),
      total: (o) => ({ total: o }),
      status: (o) => ({ status: o }),
    },
    'issueDate',
  );
  const [rows, total] = await prisma.$transaction([
    prisma.invoice.findMany({ where, orderBy, ...pageArgs(q), include: { student: studentRef } }),
    prisma.invoice.count({ where }),
  ]);
  return paginated(await withPaid(rows), total, q);
}

export async function getInvoice(id: string) {
  await refreshOverdue();
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      student: {
        select: {
          ...userRefSelect,
          email: true,
          phone: true,
          studentProfile: { select: { studentNumber: true, street: true, city: true, postcode: true, country: true } },
        },
      },
      lines: {
        orderBy: { sortOrder: 'asc' },
        include: {
          course: { select: { id: true, code: true, name: true } },
          placement: { select: { id: true, startDate: true, endDate: true } },
        },
      },
      payments: { orderBy: { date: 'asc' } },
    },
  });
  if (!invoice) throw notFound('Invoice');
  const [withBalance] = await withPaid([invoice]);
  return { ...withBalance, school: await getSchool() };
}

export async function createInvoice(input: InvoiceCreateInput) {
  const school = await getSchool();
  const student = await prisma.user.findFirst({ where: { id: input.studentId, role: 'STUDENT' } });
  if (!student) throw notFound('Student');
  const issueDate = input.issueDate ?? todayIso();
  const dueDate = input.dueDate ?? addDays(issueDate, school.paymentTermsDays);
  if (dueDate < issueDate) throw badRequest('Due date must be on or after the issue date');
  const { totals, lines } = linesData(input.lines);

  const id = await prisma.$transaction(async (tx) => {
    const number = await nextInvoiceNumber(tx, school.invoicePrefix);
    const invoice = await tx.invoice.create({
      data: {
        number,
        studentId: input.studentId,
        issueDate: toDate(issueDate),
        dueDate: toDate(dueDate),
        notes: input.notes,
        status: input.issue ? 'ISSUED' : 'DRAFT',
        ...totals,
        lines: { create: lines },
      },
      select: { id: true },
    });
    if (input.issue) await recalcInvoice(tx, invoice.id);
    return invoice.id;
  });
  return getInvoice(id);
}

export async function updateInvoice(id: string, input: InvoiceUpdateInput) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findUnique({ where: { id }, include: { _count: { select: { payments: true } } } });
    if (!existing) throw notFound('Invoice');
    if (existing.status === 'VOID') throw conflict('A void invoice cannot be changed');
    if (input.lines && existing.status !== 'DRAFT') {
      throw conflict('Line items can only be changed while the invoice is a draft');
    }

    const data: Prisma.InvoiceUpdateInput = {
      ...(input.issueDate && { issueDate: toDate(input.issueDate) }),
      ...(input.dueDate && { dueDate: toDate(input.dueDate) }),
      ...(input.notes !== undefined && { notes: input.notes }),
    };
    if (input.lines) {
      const { totals, lines } = linesData(input.lines);
      await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      Object.assign(data, totals, { lines: { create: lines } });
    }
    if (input.action === 'ISSUE') {
      if (existing.status !== 'DRAFT') throw conflict('Only drafts can be issued');
      data.status = 'ISSUED';
    }
    if (input.action === 'VOID') {
      if (existing._count.payments > 0) throw conflict('Remove the payments against this invoice before voiding it');
      data.status = 'VOID';
    }
    await tx.invoice.update({ where: { id }, data });
    await recalcInvoice(tx, id);
  });
  return getInvoice(id);
}

/** Drafts can be deleted; issued invoices must be voided so the numbering has no gaps in the ledger. */
export async function deleteInvoice(id: string) {
  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) throw notFound('Invoice');
  if (existing.status !== 'DRAFT') throw conflict('Only draft invoices can be deleted — void it instead');
  await prisma.invoice.delete({ where: { id } });
}

// ─── Payments (money in) ──────────────────────────────────────────────────────

export interface PaymentFilters {
  studentId?: string;
  invoiceId?: string;
  from?: string;
  to?: string;
}

export async function listPayments(q: ListQuery, f: PaymentFilters) {
  const where: Prisma.PaymentWhereInput = {
    ...(f.studentId && { studentId: f.studentId }),
    ...(f.invoiceId && { invoiceId: f.invoiceId }),
    ...((f.from || f.to) && { date: { ...(f.from && { gte: toDate(f.from) }), ...(f.to && { lte: toDate(f.to) }) } }),
    ...(q.search && {
      OR: [
        { reference: contains(q.search) },
        { notes: contains(q.search) },
        { invoice: { number: contains(q.search) } },
        { student: { lastName: contains(q.search) } },
      ],
    }),
  };
  const orderBy = sortArgs<Prisma.PaymentOrderByWithRelationInput>(
    q,
    { date: (o) => ({ date: o }), amount: (o) => ({ amount: o }), reference: (o) => ({ reference: o }) },
    'date',
  );
  const [items, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,
      orderBy,
      ...pageArgs(q),
      include: { student: studentRef, invoice: { select: { id: true, number: true, total: true, status: true } } },
    }),
    prisma.payment.count({ where }),
  ]);
  return paginated(items, total, q);
}

async function resolvePaymentTarget(tx: Tx, input: Partial<PaymentInput>) {
  if (!input.invoiceId) return { studentId: input.studentId ?? null, invoiceId: null };
  const invoice = await tx.invoice.findUnique({ where: { id: input.invoiceId } });
  if (!invoice) throw notFound('Invoice');
  if (invoice.status === 'DRAFT' || invoice.status === 'VOID') {
    throw conflict('Payments can only be recorded against issued invoices');
  }
  if (input.studentId && input.studentId !== invoice.studentId) {
    throw badRequest('The payment student does not match the invoice');
  }
  return { studentId: invoice.studentId, invoiceId: invoice.id };
}

export async function createPayment(input: PaymentInput) {
  return prisma.$transaction(async (tx) => {
    const target = await resolvePaymentTarget(tx, input);
    const payment = await tx.payment.create({
      data: {
        ...target,
        reference: await nextReference(tx, 'payment'),
        amount: input.amount,
        date: toDate(input.date),
        method: input.method,
        status: input.status,
        notes: input.notes,
      },
    });
    if (payment.invoiceId) await recalcInvoice(tx, payment.invoiceId);
    return payment;
  });
}

export async function updatePayment(id: string, input: Partial<PaymentInput>) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({ where: { id } });
    if (!existing) throw notFound('Payment');
    const target =
      input.invoiceId !== undefined || input.studentId !== undefined
        ? await resolvePaymentTarget(tx, {
            invoiceId: input.invoiceId === undefined ? existing.invoiceId : input.invoiceId,
            studentId: input.studentId === undefined ? existing.studentId : input.studentId,
          })
        : {};
    const { date, invoiceId: _i, studentId: _s, ...rest } = input;
    const payment = await tx.payment.update({
      where: { id },
      data: { ...rest, ...target, ...(date && { date: toDate(date) }) },
    });
    for (const invoiceId of new Set([existing.invoiceId, payment.invoiceId])) {
      if (invoiceId) await recalcInvoice(tx, invoiceId);
    }
    return payment;
  });
}

export async function deletePayment(id: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({ where: { id } });
    if (!existing) throw notFound('Payment');
    await tx.payment.delete({ where: { id } });
    if (existing.invoiceId) await recalcInvoice(tx, existing.invoiceId);
  });
}

// ─── Income & expenses ────────────────────────────────────────────────────────

const dateRange = (from?: string, to?: string) =>
  from || to ? { date: { ...(from && { gte: toDate(from) }), ...(to && { lte: toDate(to) }) } } : {};

export async function listIncome(q: ListQuery, f: { from?: string; to?: string }) {
  const where: Prisma.IncomeWhereInput = {
    ...dateRange(f.from, f.to),
    ...(q.search && { OR: [{ source: contains(q.search) }, { reference: contains(q.search) }, { description: contains(q.search) }] }),
  };
  const orderBy = sortArgs<Prisma.IncomeOrderByWithRelationInput>(
    q,
    { date: (o) => ({ date: o }), amount: (o) => ({ amount: o }), source: (o) => ({ source: o }) },
    'date',
  );
  const [items, total] = await prisma.$transaction([
    prisma.income.findMany({ where, orderBy, ...pageArgs(q) }),
    prisma.income.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function createIncome(input: IncomeInput) {
  return prisma.$transaction(async (tx) =>
    tx.income.create({ data: { ...input, date: toDate(input.date), reference: await nextReference(tx, 'income') } }),
  );
}

export const updateIncome = (id: string, input: Partial<IncomeInput>) => {
  const { date, ...rest } = input;
  return prisma.income.update({ where: { id }, data: { ...rest, ...(date && { date: toDate(date) }) } });
};

export const deleteIncome = (id: string) => prisma.income.delete({ where: { id } });

const expenseInclude = { files: { include: { file: { select: fileSummarySelect } } } } as const;

export async function listExpenses(q: ListQuery, f: { from?: string; to?: string }) {
  const where: Prisma.ExpenseWhereInput = {
    ...dateRange(f.from, f.to),
    ...(q.search && {
      OR: [{ supplier: contains(q.search) }, { reference: contains(q.search) }, { description: contains(q.search) }],
    }),
  };
  const orderBy = sortArgs<Prisma.ExpenseOrderByWithRelationInput>(
    q,
    {
      date: (o) => ({ date: o }),
      amount: (o) => ({ amount: o }),
      supplier: (o) => ({ supplier: o }),
      category: (o) => ({ category: o }),
    },
    'date',
  );
  const [items, total] = await prisma.$transaction([
    prisma.expense.findMany({ where, orderBy, ...pageArgs(q), include: expenseInclude }),
    prisma.expense.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function createExpense(input: ExpenseInput) {
  return prisma.$transaction(async (tx) =>
    tx.expense.create({
      data: { ...input, date: toDate(input.date), reference: await nextReference(tx, 'expense') },
      include: expenseInclude,
    }),
  );
}

export const updateExpense = (id: string, input: Partial<ExpenseInput>) => {
  const { date, ...rest } = input;
  return prisma.expense.update({
    where: { id },
    data: { ...rest, ...(date && { date: toDate(date) }) },
    include: expenseInclude,
  });
};

export async function deleteExpense(id: string) {
  const files = await prisma.expenseFile.findMany({ where: { expenseId: id }, include: { file: true } });
  await prisma.$transaction([
    prisma.fileAsset.deleteMany({ where: { id: { in: files.map((f) => f.fileId) } } }),
    prisma.expense.delete({ where: { id } }),
  ]);
  await Promise.all(files.map((f) => removeStoredFile(f.file.storageKey)));
}

export async function addExpenseFiles(id: string, files: Express.Multer.File[], actorId: string) {
  if (!(await prisma.expense.findUnique({ where: { id } }))) throw notFound('Expense');
  await prisma.$transaction(async (tx) => {
    for (const file of files) {
      const asset = await saveFileAsset(tx, file, actorId);
      await tx.expenseFile.create({ data: { expenseId: id, fileId: asset.id } });
    }
  });
  return prisma.expense.findUniqueOrThrow({ where: { id }, include: expenseInclude });
}

export async function removeExpenseFile(id: string, fileId: string) {
  const link = await prisma.expenseFile.findUnique({ where: { expenseId_fileId: { expenseId: id, fileId } }, include: { file: true } });
  if (!link) throw notFound('File');
  await prisma.fileAsset.delete({ where: { id: fileId } });
  await removeStoredFile(link.file.storageKey);
}

// ─── Summary ──────────────────────────────────────────────────────────────────

/** Money in vs out for a period, outstanding invoices, and a 12-month series. */
export async function financeSummary(from: string, to: string) {
  await refreshOverdue();
  const range = { gte: toDate(from), lte: toDate(to) };
  const [payments, income, expenses, outstanding, invoiced] = await Promise.all([
    prisma.payment.aggregate({ where: { status: 'COMPLETED', date: range }, _sum: { amount: true } }),
    prisma.income.aggregate({ where: { date: range }, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: { date: range }, _sum: { amount: true } }),
    prisma.invoice.findMany({
      where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } },
      select: { id: true, total: true, status: true },
    }),
    prisma.invoice.aggregate({ where: { issueDate: range, status: { notIn: ['DRAFT', 'VOID'] } }, _sum: { total: true } }),
  ]);
  const withBalances = await withPaid(outstanding);
  const outstandingTotal = roundMoney(withBalances.reduce((s, i) => s + i.balance, 0));
  const overdueTotal = roundMoney(withBalances.filter((i) => i.status === 'OVERDUE').reduce((s, i) => s + i.balance, 0));

  const monthly = await prisma.$queryRaw<{ month: string; moneyIn: number; moneyOut: number }[]>`
    WITH months AS (
      SELECT to_char(d, 'YYYY-MM') AS month
      FROM generate_series(date_trunc('month', ${toDate(to)}::date) - interval '11 months',
                           date_trunc('month', ${toDate(to)}::date), interval '1 month') AS d
    )
    SELECT m.month,
      COALESCE((SELECT SUM(amount) FROM payments p WHERE p.status = 'COMPLETED' AND to_char(p.date, 'YYYY-MM') = m.month), 0)::float8
      + COALESCE((SELECT SUM(amount) FROM incomes i WHERE to_char(i.date, 'YYYY-MM') = m.month), 0)::float8 AS "moneyIn",
      COALESCE((SELECT SUM(amount) FROM expenses e WHERE to_char(e.date, 'YYYY-MM') = m.month), 0)::float8 AS "moneyOut"
    FROM months m ORDER BY m.month`;

  const received = payments._sum.amount?.toNumber() ?? 0;
  const otherIncome = income._sum.amount?.toNumber() ?? 0;
  const spent = expenses._sum.amount?.toNumber() ?? 0;
  return {
    from,
    to,
    invoiced: invoiced._sum.total?.toNumber() ?? 0,
    received,
    otherIncome,
    moneyIn: roundMoney(received + otherIncome),
    moneyOut: spent,
    net: roundMoney(received + otherIncome - spent),
    outstanding: outstandingTotal,
    overdue: overdueTotal,
    outstandingCount: withBalances.length,
    monthly,
  };
}
