import bcrypt from 'bcryptjs';
import type { AuthUser, ChangePasswordInput, LoginInput, Permission } from '@lsms/shared';
import { config } from '../../config';
import { AppError, badRequest, unauthorized } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { hashToken, newRefreshToken, signAccessToken } from '../../lib/tokens';

const userInclude = { employeeProfile: { select: { permissions: true } } } as const;

type UserWithProfile = {
  id: string;
  email: string;
  role: AuthUser['role'];
  firstName: string;
  lastName: string;
  profileImageId: string | null;
  mustChangePassword: boolean;
  employeeProfile: { permissions: Permission[] } | null;
};

export function toAuthUser(user: UserWithProfile): AuthUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    profileImageId: user.profileImageId,
    permissions: user.role === 'STAFF' ? (user.employeeProfile?.permissions ?? []) : [],
    mustChangePassword: user.mustChangePassword,
  };
}

async function issueSession(user: UserWithProfile) {
  const authUser = toAuthUser(user);
  const accessToken = signAccessToken({ sub: user.id, role: user.role, permissions: authUser.permissions });
  const refreshToken = newRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + config.refreshTokenDays * 86_400_000),
    },
  });
  return { accessToken, refreshToken, user: authUser };
}

// A fixed hash so failed lookups take as long as real password checks (no user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email }, include: userInclude });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Invalid email or password');
  if (!user.isActive) throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return issueSession(user);
}

/**
 * Rotates a refresh token. Presenting an already-revoked token is treated as theft:
 * every session for that user is revoked.
 */
export async function refresh(rawToken: string | undefined) {
  if (!rawToken) throw unauthorized('No session');
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: { include: userInclude } },
  });
  if (!stored) throw unauthorized('Session not found');
  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw unauthorized('Session was revoked');
  }
  if (stored.expiresAt < new Date()) throw unauthorized('Session expired');
  if (!stored.user.isActive) throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');

  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
  return issueSession(stored.user);
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(userId: string, input: ChangePasswordInput) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw badRequest('Current password is incorrect', { fields: { currentPassword: 'Incorrect password' } });
  }
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false },
  });
}

export async function getAuthUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: userInclude });
  if (!user || !user.isActive) throw unauthorized();
  return toAuthUser(user);
}

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);
