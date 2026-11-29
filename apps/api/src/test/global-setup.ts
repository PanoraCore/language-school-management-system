import { execSync } from 'node:child_process';
import path from 'node:path';
import dotenv from 'dotenv';

/**
 * Runs once before the integration suite: points Prisma at the test database
 * (DATABASE_URL_TEST) and applies any pending migrations. This never drops data;
 * each test file empties the test tables itself (see int-setup.ts).
 */
export default function setup() {
  const apiRoot = path.resolve(import.meta.dirname, '../..');
  dotenv.config({ path: path.join(apiRoot, '.env'), quiet: true });
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set in apps/api/.env — integration tests need a test database');
  if (!/test/i.test(new URL(url).pathname)) {
    throw new Error('DATABASE_URL_TEST must point at a database whose name contains "test"');
  }

  execSync('npx prisma migrate deploy', {
    cwd: apiRoot,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
