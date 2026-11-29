import { forbidden } from './errors';
import type { Db } from './prisma';

/** Enrolment statuses that still give a student access to course content (not WITHDRAWN). */
export const ACCESS_ENROLMENT = ['ACTIVE', 'COMPLETED'] as const;

export async function teachesCourse(db: Db, teacherId: string, courseId: string): Promise<boolean> {
  const row = await db.courseTeacher.findUnique({ where: { courseId_teacherId: { courseId, teacherId } } });
  return !!row;
}

export async function assertTeachesCourse(db: Db, teacherId: string, courseId: string) {
  if (!(await teachesCourse(db, teacherId, courseId))) throw forbidden('You do not teach this course');
}

export async function isEnrolled(db: Db, studentId: string, courseId: string): Promise<boolean> {
  const row = await db.enrolment.findFirst({
    where: { studentId, courseId, status: { in: [...ACCESS_ENROLMENT] } },
    select: { id: true },
  });
  return !!row;
}

export async function assertEnrolled(db: Db, studentId: string, courseId: string) {
  if (!(await isEnrolled(db, studentId, courseId))) throw forbidden('You are not enrolled on this course');
}

export async function courseIdsTaughtBy(db: Db, teacherId: string): Promise<string[]> {
  const rows = await db.courseTeacher.findMany({ where: { teacherId }, select: { courseId: true } });
  return rows.map((r) => r.courseId);
}

export async function courseIdsOfStudent(db: Db, studentId: string, activeOnly = false): Promise<string[]> {
  const rows = await db.enrolment.findMany({
    where: { studentId, status: activeOnly ? 'ACTIVE' : { in: [...ACCESS_ENROLMENT] } },
    select: { courseId: true },
  });
  return rows.map((r) => r.courseId);
}
