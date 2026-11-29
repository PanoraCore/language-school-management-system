import { defineConfig } from 'vitest/config';

// Unit tests never touch a database (Prisma is mocked where needed).
// Integration tests run the real app against the lsms_test database (DATABASE_URL_TEST).
const testEnv = {
  NODE_ENV: 'test',
  JWT_ACCESS_SECRET: 'test-access-secret-0123456789',
  JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789',
  STORAGE_DIR: './storage-test',
};

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.int.test.ts'],
          env: { ...testEnv, DATABASE_URL: 'postgresql://unit:unit@localhost:5432/unit_not_used' },
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          env: testEnv,
          globalSetup: ['src/test/global-setup.ts'],
          setupFiles: ['src/test/int-setup.ts'],
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/**/*.test.ts', 'src/test/**', 'src/server.ts', 'src/types/**'],
    },
  },
});
