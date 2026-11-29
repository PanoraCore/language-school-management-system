import type { EmployeeCreateInput, EmployeeUpdateInput, ListQuery, Role } from '@lsms/shared';
import { nextReference } from '../../lib/counters';
import { toDateOrUndefined } from '../../lib/dates';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { contains, pageArgs, paginated, sortArgs } from '../../lib/list';
import { type Prisma, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { publicUserSelect, splitFields } from '../../lib/users';
import { hashPassword } from '../auth/service';
import { fileSummarySelect } from '../people/files';

const EMPLOYEE_ROLES: Role[] = ['ADMIN', 'STAFF', 'TEACHER'];
const USER_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'isActive', 'role'] as const;

export interface EmployeeFilters {
  role?: Role;
  department?: string;
  active?: boolean;
}

export async function listEmployees(q: ListQuery, f: EmployeeFilters) {
  const where: Prisma.UserWhereInput = {
    role: f.role ?? { in: EMPLOYEE_ROLES },
    isActive: f.active ?? true,
    ...(f.department && { employeeProfile: { department: f.department } }),
    ...(q.search && {
      OR: [
        { firstName: contains(q.search) },
        { lastName: contains(q.search) },
        { email: contains(q.search) },
        { employeeProfile: { staffNumber: contains(q.search) } },
        { employeeProfile: { specialization: contains(q.search) } },
      ],
    }),
  };
  const orderBy = sortArgs<Prisma.UserOrderByWithRelationInput | Prisma.UserOrderByWithRelationInput[]>(
    q,
    {
      name: (o) => [{ firstName: o }, { lastName: o }],
      role: (o) => ({ role: o }),
      email: (o) => ({ email: o }),
      staffNumber: (o) => ({ employeeProfile: { staffNumber: o } }),
      createdAt: (o) => ({ createdAt: o }),
    },
    'name',
  );
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      orderBy,
      ...pageArgs(q),
      select: {
        ...publicUserSelect,
        employeeProfile: {
          select: { staffNumber: true, jobTitle: true, department: true, specialization: true, permissions: true },
        },
        courseTeaching: { select: { course: { select: { id: true, code: true, name: true, status: true } } } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  return paginated(items, total, q);
}

export async function getEmployee(id: string) {
  const employee = await prisma.user.findFirst({
    where: { id, role: { in: EMPLOYEE_ROLES } },
    select: {
      ...publicUserSelect,
      employeeProfile: true,
      courseTeaching: {
        select: {
          isLead: true,
          course: { select: { id: true, code: true, name: true, level: true, status: true, startDate: true, endDate: true } },
        },
      },
      documents: { orderBy: { createdAt: 'desc' }, include: { file: { select: fileSummarySelect } } },
      leaveRequests: { orderBy: { startDate: 'desc' }, take: 20 },
    },
  });
  if (!employee) throw notFound('Staff member');
  return employee;
}

/** Only ADMIN may create admins, change roles, or grant permissions. */
function assertCanManage(actor: AuthClaims, targetRole: Role | undefined, touchesPrivileges: boolean) {
  if (actor.role === 'ADMIN') return;
  if (targetRole === 'ADMIN') throw forbidden('Only an administrator can manage administrator accounts');
  if (touchesPrivileges) throw forbidden('Only an administrator can change roles or permissions');
}

function profileData(fields: Partial<EmployeeCreateInput>) {
  const { startDate, ...rest } = fields;
  return { ...rest, ...(startDate !== undefined && { startDate: toDateOrUndefined(startDate) }) };
}

export async function createEmployee(actor: AuthClaims, input: EmployeeCreateInput) {
  assertCanManage(actor, input.role, input.permissions.length > 0);
  const { password, ...fields } = input;
  const { picked: userFields, rest: profileFields } = splitFields(fields, USER_FIELDS);
  if (input.role !== 'STAFF') profileFields.permissions = [];
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { email: input.email } })) {
      throw conflict('A user with this email already exists');
    }
    const staffNumber = await nextReference(tx, 'staff');
    return tx.user.create({
      data: {
        ...(userFields as { firstName: string; lastName: string; email: string; role: Role }),
        passwordHash,
        mustChangePassword: true,
        employeeProfile: { create: { staffNumber, ...profileData(profileFields) } },
      },
      select: { id: true },
    });
  });
}

export async function updateEmployee(actor: AuthClaims, id: string, input: EmployeeUpdateInput) {
  const existing = await ensureEmployeeRow(id);
  const changesRole = input.role !== undefined && input.role !== existing.role;
  assertCanManage(actor, existing.role, changesRole || input.permissions !== undefined);
  if (input.role === 'ADMIN') assertCanManage(actor, 'ADMIN', true);
  if (id === actor.sub && (changesRole || input.isActive === false)) {
    throw badRequest('You cannot change your own role or deactivate yourself');
  }

  const { password, ...fields } = input;
  const { picked: userFields, rest: profileFields } = splitFields(fields, USER_FIELDS);
  const finalRole = input.role ?? existing.role;
  if (finalRole !== 'STAFF') profileFields.permissions = [];

  if (finalRole !== 'TEACHER' && existing.role === 'TEACHER') {
    const teaching = await prisma.courseTeacher.count({ where: { teacherId: id } });
    if (teaching > 0) throw conflict('Remove this teacher from their courses before changing their role');
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        ...userFields,
        ...(password && { passwordHash: await hashPassword(password), mustChangePassword: true }),
        employeeProfile: { update: profileData(profileFields) },
      },
    });
    // role/permission changes take effect on next token refresh; revoke sessions so it's immediate
    if (changesRole || input.permissions !== undefined || input.isActive === false) {
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
  });
  return getEmployee(id);
}

export async function deactivateEmployee(actor: AuthClaims, id: string) {
  const existing = await ensureEmployeeRow(id);
  assertCanManage(actor, existing.role, false);
  if (id === actor.sub) throw badRequest('You cannot deactivate yourself');
  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { isActive: false } }),
    prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
}

async function ensureEmployeeRow(id: string) {
  const row = await prisma.user.findFirst({ where: { id, role: { in: EMPLOYEE_ROLES } }, select: { id: true, role: true } });
  if (!row) throw notFound('Staff member');
  return row;
}

export async function ensureEmployee(id: string) {
  await ensureEmployeeRow(id);
}
