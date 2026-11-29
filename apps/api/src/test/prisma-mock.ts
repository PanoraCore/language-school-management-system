import { mockDeep, mockReset } from 'vitest-mock-extended';
import type { PrismaClient } from '../generated/prisma/client';

/**
 * Deep mock of the Prisma client for unit tests. Use with:
 *   vi.mock('<relative>/lib/prisma', async () => (await import('<relative>/test/prisma-mock')).prismaModule);
 * Interactive transactions run their callback against the same mock.
 */
export const prismaMock = mockDeep<PrismaClient>();

export function resetPrismaMock() {
  mockReset(prismaMock);
  prismaMock.$transaction.mockImplementation(async (arg: unknown) => {
    if (typeof arg === 'function') return (arg as (tx: PrismaClient) => unknown)(prismaMock);
    return Promise.all(arg as Promise<unknown>[]);
  });
}
resetPrismaMock();

export const prismaModule = { prisma: prismaMock };
