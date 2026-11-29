import { formatReference } from '@lsms/shared';
import type { Db } from './prisma';

export type CounterKey = 'student' | 'staff' | 'invoice' | 'payment' | 'income' | 'expense';

/**
 * Atomically takes the next value of a counter. Numbers are never reused, even after deletes
 * (v1 used count()+1, which produced duplicates). Call inside the same transaction as the insert.
 */
export async function nextCounter(db: Db, key: CounterKey): Promise<number> {
  const rows = await db.$queryRaw<{ value: number }[]>`
    INSERT INTO counters ("key", "nextValue") VALUES (${key}, 2)
    ON CONFLICT ("key") DO UPDATE SET "nextValue" = counters."nextValue" + 1
    RETURNING "nextValue" - 1 AS value`;
  return Number(rows[0].value);
}

const PREFIX: Record<Exclude<CounterKey, 'invoice'>, string> = {
  student: 'STU-',
  staff: 'STF-',
  payment: 'PAY-',
  income: 'INC-',
  expense: 'EXP-',
};

export async function nextReference(db: Db, key: Exclude<CounterKey, 'invoice'>): Promise<string> {
  return formatReference(PREFIX[key], await nextCounter(db, key));
}

export async function nextInvoiceNumber(db: Db, prefix: string): Promise<string> {
  return formatReference(prefix, await nextCounter(db, 'invoice'));
}
