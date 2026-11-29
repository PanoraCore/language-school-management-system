import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client';
import { prismaMock, resetPrismaMock } from '../../test/prisma-mock';

vi.mock('../../lib/prisma', async () => (await import('../../test/prisma-mock')).prismaModule);

const { recalcInvoice, createPayment } = await import('./service');

const D = (n: number) => new Prisma.Decimal(n);
const invoice = (over: object = {}) => ({
  id: 'inv',
  status: 'ISSUED',
  total: D(500),
  dueDate: new Date('2999-01-01T00:00:00Z'),
  studentId: 'stu',
  ...over,
});

beforeEach(() => resetPrismaMock());

describe('recalcInvoice', () => {
  it('marks an invoice PARTIALLY_PAID then PAID as payments come in', async () => {
    prismaMock.invoice.findUniqueOrThrow.mockResolvedValue(invoice() as never);
    prismaMock.payment.aggregate.mockResolvedValue({ _sum: { amount: D(200) } } as never);
    await recalcInvoice(prismaMock, 'inv');
    expect(prismaMock.invoice.update).toHaveBeenLastCalledWith({ where: { id: 'inv' }, data: { status: 'PARTIALLY_PAID' } });

    prismaMock.invoice.findUniqueOrThrow.mockResolvedValue(invoice({ status: 'PARTIALLY_PAID' }) as never);
    prismaMock.payment.aggregate.mockResolvedValue({ _sum: { amount: D(500) } } as never);
    await recalcInvoice(prismaMock, 'inv');
    expect(prismaMock.invoice.update).toHaveBeenLastCalledWith({ where: { id: 'inv' }, data: { status: 'PAID' } });
  });

  it('does not write when the status is unchanged', async () => {
    prismaMock.invoice.findUniqueOrThrow.mockResolvedValue(invoice() as never);
    prismaMock.payment.aggregate.mockResolvedValue({ _sum: { amount: null } } as never);
    await recalcInvoice(prismaMock, 'inv');
    expect(prismaMock.invoice.update).not.toHaveBeenCalled();
  });
});

describe('createPayment', () => {
  it('refuses payments against draft or void invoices', async () => {
    prismaMock.invoice.findUnique.mockResolvedValue(invoice({ status: 'DRAFT' }) as never);
    await expect(
      createPayment({ invoiceId: 'inv', amount: 10, date: '2026-01-01', method: 'CARD', status: 'COMPLETED' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("refuses a student that doesn't match the invoice", async () => {
    prismaMock.invoice.findUnique.mockResolvedValue(invoice() as never);
    await expect(
      createPayment({ invoiceId: 'inv', studentId: 'someone-else', amount: 10, date: '2026-01-01', method: 'CARD', status: 'COMPLETED' }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
