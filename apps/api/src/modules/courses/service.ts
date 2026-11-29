import type { CourseCreateInput, CourseStatus, CourseUpdateInput, EnrolmentStatus, ListQuery } from '@lsms/shared';
import { toDate } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { contains, pageArgs, paginated, sortArgs } from '../../lib/list';
import { type Prisma, prisma, type Tx } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { syncCourseConversation } from '../messaging/course-sync';
import { regenerateCourseLessons, TX_OPTS } from '../timetable/service';

const courseListSelect = {
  id: true,
  code: true,
  name: true,
  level: true,
  status: true,
  startDate: true,
  endDate: true,
  price: true,
  maxStudents: true,
  teachers: { select: { isLead: true, teacher: { select: userRefSelect } }, orderBy: { isLead: 'desc' } },
  slots: {
    select: { dayOfWeek: true, startTime: true, endTime: true, room: { select: { name: true } } },
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  },
  _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.CourseSelect;

export interface CourseFilters {
  status?: CourseStatus;
  level?: string;
  teacherId?: string;
}

export async function listCourses(q: ListQuery, f: CourseFilters) {
  const where: Prisma.CourseWhereInput = {
    ...(f.status ? { status: f.status } : { status: { not: 'ARCHIVED' } }),
    ...(f.level && { level: f.level as never }),
    ...(f.teacherId && { teachers: { some: { teacherId: f.teacherId } } }),
    ...(q.search && {
      OR: [{ name: contains(q.search) }, { code: contains(q.search) }, { description: contains(q.search) }],
    }),
  };
  const orderBy = sortArgs<Prisma.CourseOrderByWithRelationInput>(
    q,
    {
      name: (o) => ({ name: o }),
      code: (o) => ({ code: o }),
      startDate: (o) => ({ startDate: o }),
      level: (o) => ({ level: o }),
      status: (o) => ({ status: o }),
    },
    'startDate',
  );
  const [items, total] = await prisma.$transaction([
    prisma.course.findMany({ where, select: courseListSelect, orderBy, ...pageArgs(q) }),
    prisma.course.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getCourse(id: string) {
  const course = await prisma.course.findUnique({
    where: { id },
    include: {
      teachers: {
        select: {
          isLead: true,
          teacher: {
            select: { ...userRefSelect, email: true, employeeProfile: { select: { specialization: true } } },
          },
        },
        orderBy: { isLead: 'desc' },
      },
      enrolments: {
        include: {
          student: {
            select: { ...userRefSelect, email: true, studentProfile: { select: { studentNumber: true, cefrLevel: true } } },
          },
        },
        orderBy: [{ status: 'asc' }, { enrolledAt: 'asc' }],
      },
      slots: {
        include: { room: { select: { id: true, name: true } }, teacher: { select: userRefSelect } },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      },
      _count: {
        select: {
          lessons: true,
          assessments: true,
          assignments: true,
          resources: true,
        },
      },
    },
  });
  if (!course) throw notFound('Course');
  return course;
}

async function assertTeachers(tx: Tx, teacherIds: string[]) {
  if (teacherIds.length === 0) return;
  const found = await tx.user.count({ where: { id: { in: teacherIds }, role: 'TEACHER', isActive: true } });
  if (found !== new Set(teacherIds).size) throw badRequest('Every course teacher must be an active teacher');
}

async function setTeachers(tx: Tx, courseId: string, teacherIds: string[], leadTeacherId?: string) {
  const unique = [...new Set(teacherIds)];
  await assertTeachers(tx, unique);
  await tx.courseTeacher.deleteMany({ where: { courseId, teacherId: { notIn: unique } } });
  // slots taught by a removed teacher become unassigned
  await tx.scheduleSlot.updateMany({ where: { courseId, teacherId: { notIn: unique } }, data: { teacherId: null } });
  const lead = leadTeacherId ?? unique[0];
  for (const teacherId of unique) {
    await tx.courseTeacher.upsert({
      where: { courseId_teacherId: { courseId, teacherId } },
      create: { courseId, teacherId, isLead: teacherId === lead },
      update: { isLead: teacherId === lead },
    });
  }
}

function courseData(input: CourseUpdateInput) {
  const { teacherIds: _t, leadTeacherId: _l, startDate, endDate, ...rest } = input;
  return {
    ...rest,
    ...(startDate && { startDate: toDate(startDate) }),
    ...(endDate && { endDate: toDate(endDate) }),
  };
}

export async function createCourse(input: CourseCreateInput, actorId: string) {
  const id = await prisma.$transaction(async (tx) => {
    const course = await tx.course.create({
      data: courseData(input) as Prisma.CourseUncheckedCreateInput,
      select: { id: true },
    });
    await setTeachers(tx, course.id, input.teacherIds, input.leadTeacherId);
    await syncCourseConversation(tx, course.id, actorId);
    return course.id;
  }, TX_OPTS);
  return getCourse(id);
}

export async function updateCourse(id: string, input: CourseUpdateInput, actorId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.course.findUnique({ where: { id } });
    if (!existing) throw notFound('Course');
    const start = input.startDate ?? existing.startDate.toISOString().slice(0, 10);
    const end = input.endDate ?? existing.endDate.toISOString().slice(0, 10);
    if (end < start) throw badRequest('End date must be on or after start date', { fields: { endDate: 'Before start date' } });

    await tx.course.update({ where: { id }, data: courseData(input) });
    if (input.teacherIds) await setTeachers(tx, id, input.teacherIds, input.leadTeacherId);
    if (input.startDate || input.endDate || input.teacherIds) await regenerateCourseLessons(tx, id);
    if (input.teacherIds) await syncCourseConversation(tx, id, actorId);
  }, TX_OPTS);
  return getCourse(id);
}

/** Only courses nobody ever enrolled on can be deleted; otherwise archive them. */
export async function deleteCourse(id: string) {
  const course = await prisma.course.findUnique({
    where: { id },
    include: { _count: { select: { enrolments: true, assessments: true, assignments: true, invoiceLines: true } } },
  });
  if (!course) throw notFound('Course');
  const c = course._count;
  if (c.enrolments || c.assessments || c.assignments || c.invoiceLines) {
    throw conflict('This course has students, grades, homework or invoices — archive it instead');
  }
  await prisma.course.delete({ where: { id } });
}

// ─── Enrolments ───────────────────────────────────────────────────────────────

/**
 * Enrols a student, re-activating a previous withdrawal. The course row is locked so two
 * concurrent enrolments can't both take the last place.
 */
export async function enrolStudent(courseId: string, studentId: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ maxStudents: number | null; status: string }[]>`
      SELECT "maxStudents", status FROM courses WHERE id = ${courseId} FOR UPDATE`;
    if (locked.length === 0) throw notFound('Course');
    if (locked[0].status === 'ARCHIVED') throw conflict('This course is archived');

    const student = await tx.user.findFirst({ where: { id: studentId, role: 'STUDENT', isActive: true } });
    if (!student) throw notFound('Student');

    const existing = await tx.enrolment.findUnique({ where: { courseId_studentId: { courseId, studentId } } });
    if (existing?.status === 'ACTIVE') throw conflict('This student is already enrolled');

    const max = locked[0].maxStudents;
    if (max !== null) {
      const active = await tx.enrolment.count({ where: { courseId, status: 'ACTIVE' } });
      if (active >= max) throw conflict(`This course is full (${max} students)`);
    }

    const enrolment = existing
      ? await tx.enrolment.update({
          where: { id: existing.id },
          data: { status: 'ACTIVE', withdrawnAt: null, enrolledAt: new Date() },
        })
      : await tx.enrolment.create({ data: { courseId, studentId } });
    await syncCourseConversation(tx, courseId, actorId);
    return enrolment;
  }, TX_OPTS);
}

export async function setEnrolmentStatus(courseId: string, studentId: string, status: EnrolmentStatus, actorId: string) {
  if (status === 'ACTIVE') return enrolStudent(courseId, studentId, actorId);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.enrolment.findUnique({ where: { courseId_studentId: { courseId, studentId } } });
    if (!existing) throw notFound('Enrolment');
    const enrolment = await tx.enrolment.update({
      where: { id: existing.id },
      data: { status, withdrawnAt: status === 'WITHDRAWN' ? new Date() : null },
    });
    await syncCourseConversation(tx, courseId, actorId);
    return enrolment;
  }, TX_OPTS);
}
