import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../lib/errors';
import { signAccessToken } from '../lib/tokens';
import { authenticate, hasPermission, requirePermission, requireRole } from './auth';

const run = (mw: (req: Request, res: Response, next: NextFunction) => void, req: Partial<Request>) => {
  const next = vi.fn();
  mw(req as Request, {} as Response, next);
  return { next, error: next.mock.calls[0]?.[0] as AppError | undefined, req };
};

describe('authenticate', () => {
  it('rejects a missing token with 401', () => {
    const { error } = run(authenticate, { headers: {} });
    expect(error?.status).toBe(401);
  });

  it('rejects a malformed token with 401', () => {
    const { error } = run(authenticate, { headers: { authorization: 'Bearer nope' } });
    expect(error?.status).toBe(401);
  });

  it('attaches the claims from a valid token', () => {
    const token = signAccessToken({ sub: 'u1', role: 'STAFF', permissions: ['FINANCE'] });
    const { error, req } = run(authenticate, { headers: { authorization: `Bearer ${token}` } });
    expect(error).toBeUndefined();
    expect(req.auth).toEqual({ sub: 'u1', role: 'STAFF', permissions: ['FINANCE'] });
  });
});

describe('requireRole', () => {
  it('allows listed roles and forbids others', () => {
    expect(run(requireRole('ADMIN', 'STAFF'), { auth: { sub: 'a', role: 'STAFF', permissions: [] } }).error).toBeUndefined();
    expect(run(requireRole('ADMIN', 'STAFF'), { auth: { sub: 'a', role: 'TEACHER', permissions: [] } }).error?.status).toBe(403);
  });

  it('401s when not authenticated', () => {
    expect(run(requireRole('ADMIN'), {}).error?.status).toBe(401);
  });
});

describe('permissions', () => {
  it('gives ADMIN every permission', () => {
    expect(hasPermission({ role: 'ADMIN', permissions: [] }, 'FINANCE')).toBe(true);
  });

  it('checks the permission list for STAFF', () => {
    expect(hasPermission({ role: 'STAFF', permissions: ['STUDENTS'] }, 'STUDENTS')).toBe(true);
    expect(hasPermission({ role: 'STAFF', permissions: ['STUDENTS'] }, 'FINANCE')).toBe(false);
  });

  it('never grants office permissions to teachers or students, even if the token claims them', () => {
    expect(hasPermission({ role: 'TEACHER', permissions: ['FINANCE'] }, 'FINANCE')).toBe(false);
    expect(hasPermission({ role: 'STUDENT', permissions: ['STUDENTS'] }, 'STUDENTS')).toBe(false);
  });

  it('requirePermission returns 403 without the permission', () => {
    const mw = requirePermission('FINANCE');
    expect(run(mw, { auth: { sub: 's', role: 'STAFF', permissions: [] } }).error?.status).toBe(403);
    expect(run(mw, { auth: { sub: 's', role: 'STAFF', permissions: ['FINANCE'] } }).error).toBeUndefined();
  });
});
