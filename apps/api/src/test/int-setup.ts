// Runs in each integration-test worker before any test file is imported.
import path from 'node:path';
import dotenv from 'dotenv';
import { afterAll, beforeAll } from 'vitest';

dotenv.config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
// Safety net: the tests truncate every table, so never run them against a non-test database.
if (!/test/i.test(new URL(process.env.DATABASE_URL ?? 'postgresql://x/none').pathname)) {
  throw new Error('Refusing to run integration tests: DATABASE_URL_TEST must name a *test* database');
}

const { prisma } = await import('../lib/prisma');
const { truncateAll } = await import('./factories');

// Each test file starts from an empty database.
beforeAll(async () => {
  await truncateAll();
});

afterAll(async () => {
  await prisma.$disconnect();
});
