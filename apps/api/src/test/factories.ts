// Test-data builders for integration tests. They write straight to the database
// (bypassing the API) so each test only exercises the behaviour it's about.
import bcrypt from 'bcryptjs';
import supertest from 'supertest';
import type { Permission, Role } from '@lsms/shared';
import { createApp } from '../app';
import { nextReference } from '../lib/counters';
import { addDays, todayIso, toDate } from '../lib/dates';
import { prisma } from '../lib/prisma';
import { signAccessToken } from '../lib/tokens';

export const PASSWORD = 'Password123!';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

export const app = createApp();
export const request = () => supertest(app);

export async function truncateAll() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

let seq = 0;
const unique = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface TestUser {
  id: string;
  email: string;
  role: Role;
  token: string;
  /** Supertest helpers pre-authenticated as this user. */
  get: (url: string) => supertest.Test;
  post: (url: string) => supertest.Test;
  put: (url: string) => supertest.Test;
  patch: (url: string) => supertest.Test;
  del: (url: string) => supertest.Test;
}

function asUser(user: { id: string; email: string; role: Role }, permissions: Permission[]): TestUser {
  const token = signAccessToken({ sub: user.id, role: user.role, permissions: user.role === 'STAFF' ? permissions : [] });
  const auth = (t: supertest.Test) => t.set('Authorization', `Bearer ${token}`);
  return {
    ...user,
    token,
    get: (url) => auth(request().get(url)),
    post: (url) => auth(request().post(url)),
    put: (url) => auth(request().put(url)),
    patch: (url) => auth(request().patch(url)),
    del: (url) => auth(request().delete(url)),
  };
}

export async function makeUser(role: Role, opts: { permissions?: Permission[]; firstName?: string; isActive?: boolean } = {}) {
  const email = `${role.toLowerCase()}-${unique()}@test.local`;
  const isStudent = role === 'STUDENT';
  const user = await prisma.user.create({
    data: {
      email,
      role,
      passwordHash,
      firstName: opts.firstName ?? role.charAt(0) + role.slice(1).toLowerCase(),
      lastName: unique(),
      isActive: opts.isActive ?? true,
      ...(isStudent
        ? { studentProfile: { create: { studentNumber: await nextReference(prisma, 'student') } } }
        : {
            employeeProfile: {
              create: { staffNumber: await nextReference(prisma, 'staff'), permissions: opts.permissions ?? [] },
            },
          }),
    },
  });
  return asUser(user, opts.permissions ?? []);
}

/** An ACTIVE course that started 3 weeks ago and runs for 8 more, taught by the given teachers. */
export async function makeCourse(teacherIds: string[], opts: { maxStudents?: number; startOffset?: number; weeks?: number } = {}) {
  const start = addDays(todayIso(), opts.startOffset ?? -21);
  return prisma.course.create({
    data: {
      code: `C${unique()}`.slice(0, 20).toUpperCase(),
      name: 'Test course',
      startDate: toDate(start),
      endDate: toDate(addDays(start, (opts.weeks ?? 11) * 7)),
      status: 'ACTIVE',
      maxStudents: opts.maxStudents,
      price: 1000,
      teachers: { create: teacherIds.map((teacherId, i) => ({ teacherId, isLead: i === 0 })) },
    },
  });
}

export function enrol(courseId: string, studentId: string) {
  return prisma.enrolment.create({ data: { courseId, studentId } });
}

export function makeLesson(courseId: string, date: string, teacherId: string | null = null) {
  return prisma.lesson.create({
    data: { courseId, date: toDate(date), startTime: '09:00', endTime: '11:00', teacherId },
  });
}
