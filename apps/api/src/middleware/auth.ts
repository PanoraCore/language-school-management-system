import type { NextFunction, Request, Response } from 'express';
import type { Permission, Role } from '@lsms/shared';
import { forbidden, unauthorized } from '../lib/errors';
import { type AuthClaims, verifyAccessToken } from '../lib/tokens';

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) return next(unauthorized());
  try {
    req.auth = verifyAccessToken(token);
    next();
  } catch {
    next(unauthorized('Session expired, please sign in again'));
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!roles.includes(req.auth.role)) return next(forbidden());
    next();
  };
}

/** ADMIN always passes; STAFF needs the permission; nobody else passes. */
export const hasPermission = (auth: Pick<AuthClaims, 'role' | 'permissions'>, permission: Permission) =>
  auth.role === 'ADMIN' || (auth.role === 'STAFF' && auth.permissions.includes(permission));

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!hasPermission(req.auth, permission)) return next(forbidden('Your account does not have this permission'));
    next();
  };
}

/** Returns the authenticated claims or throws 401 — use inside handlers behind authenticate. */
export function authOf(req: Request): AuthClaims {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
