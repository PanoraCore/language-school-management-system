import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Permission, Role } from '@lsms/shared';
import { config } from '../config';

/** Claims carried in the short-lived access token (and attached to req.auth). */
export interface AuthClaims {
  sub: string; // user id
  role: Role;
  permissions: Permission[];
}

export function signAccessToken(claims: AuthClaims): string {
  return jwt.sign(claims, config.JWT_ACCESS_SECRET, { expiresIn: config.accessTokenTtl });
}

export function verifyAccessToken(token: string): AuthClaims {
  const payload = jwt.verify(token, config.JWT_ACCESS_SECRET) as jwt.JwtPayload & AuthClaims;
  return { sub: payload.sub, role: payload.role, permissions: payload.permissions ?? [] };
}

/** Opaque refresh token; only its sha256 hash is stored. */
export const newRefreshToken = () => crypto.randomBytes(48).toString('base64url');
export const hashToken = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex');
