import type { ListQuery, StudentCreateInput, StudentUpdateInput } from '@lsms/shared';
import { nextReference } from '../../lib/counters';
import { toDateOrUndefined } from '../../lib/dates';
import { conflict, notFound } from '../../lib/errors';
import { contains, pageArgs, paginated, sortArgs } from '../../lib/list';
import { type Prisma, prisma } from '../../lib/prisma';
import { publicUserSelect, splitFields, userRefSelect } from '../../lib/users';
import { hashPassword } from '../auth/service';
import { fileSummarySelect } from '../people/files';

const USER_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'isActive'] as const;

const listSelect = {
  ...publicUserSelect,
  studentProfile: { select: { studentNumber: true, cefrLevel: true, nationality: true } },
  enrolments: {
    where: { status: 'ACTIVE' },
    select: { course: { select: { id: true, code: true, name: true } } },
  },
} satisfies Prisma.UserSelect;

export interface StudentFilters {
  courseId?: string;
  level?: string;
  active?: boolean;
}

export async function listStudents(q: ListQuery, f: StudentFilters) {
  const where: Prisma.UserWhereInput = {
    role: 'STUDENT',
    isActive: f.active ?? true,
    ...(q.search && {
      OR: [
        { firstName: contains(q.search) },
        { lastName: contains(q.search) },
        { email: contains(q.search) },
        { phone: contains(q.search) },
        { studentProfile: { studentNumber: contains(q.search) } },
      ],
    }),
    ...(f.courseId && { enrolments: { some: { courseId: f.courseId, status: 'ACTIVE' } } }),
    ...(f.level && { studentProfile: { cefrLevel: f.level as never } }),
  };
  const orderBy = sortArgs<Prisma.UserOrderByWithRelationInput | Prisma.UserOrderByWithRelationInput[]>(
    q,
    {
      name: (o) => [{ firstName: o }, { lastName: o }],
      lastName: (o) => ({ lastName: o }),
      email: (o) => ({ email: o }),
      studentNumber: (o) => ({ studentProfile: { studentNumber: o } }),
      createdAt: (o) => ({ createdAt: o }),
    },
    'name',
  );
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({ where, select: listSelect, orderBy, ...pageArgs(q) }),
    prisma.user.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getStudent(id: string) {
  const student = await prisma.user.findFirst({
    where: { id, role: 'STUDENT' },
    select: {
      ...publicUserSelect,
      studentProfile: true,
      enrolments: {
        orderBy: { enrolledAt: 'desc' },
        include: {
          course: {
            select: {
              id: true,
              code: true,
              name: true,
              level: true,
              startDate: true,
              endDate: true,
              status: true,
              teachers: { select: { isLead: true, teacher: { select: userRefSelect } } },
            },
          },
        },
      },
      placements: {
        orderBy: { startDate: 'desc' },
        include: { accommodation: { select: { id: true, propertyName: true, city: true } } },
      },
      documents: {
        orderBy: { createdAt: 'desc' },
        include: { file: { select: fileSummarySelect } },
      },
    },
  });
  if (!student) throw notFound('Student');
  return student;
}

function profileData(input: Partial<StudentCreateInput>) {
  const { dateOfBirth, ...rest } = input;
  return { ...rest, ...(dateOfBirth !== undefined && { dateOfBirth: toDateOrUndefined(dateOfBirth) }) };
}

export async function createStudent(input: StudentCreateInput) {
  const { password, ...fields } = input;
  const { picked: userFields, rest: profileFields } = splitFields(fields, USER_FIELDS);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { email: input.email } })) {
      throw conflict('A user with this email already exists');
    }
    const studentNumber = await nextReference(tx, 'student');
    const user = await tx.user.create({
      data: {
        ...(userFields as { firstName: string; lastName: string; email: string; phone?: string }),
        role: 'STUDENT',
        passwordHash,
        mustChangePassword: true,
        studentProfile: { create: { studentNumber, ...profileData(profileFields) } },
      },
      select: { id: true },
    });
    return user;
  });
}

export async function updateStudent(id: string, input: StudentUpdateInput) {
  await ensureStudent(id);
  const { password, ...fields } = input;
  const { picked: userFields, rest: profileFields } = splitFields(fields, USER_FIELDS);
  await prisma.user.update({
    where: { id },
    data: {
      ...userFields,
      ...(password && { passwordHash: await hashPassword(password), mustChangePassword: true }),
      studentProfile: { update: profileData(profileFields) },
    },
  });
  return getStudent(id);
}

/** Students are deactivated, never deleted, so their academic and financial history stays intact. */
export async function deactivateStudent(id: string) {
  await ensureStudent(id);
  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { isActive: false } }),
    prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
}

export async function ensureStudent(id: string) {
  const exists = await prisma.user.findFirst({ where: { id, role: 'STUDENT' }, select: { id: true } });
  if (!exists) throw notFound('Student');
}
