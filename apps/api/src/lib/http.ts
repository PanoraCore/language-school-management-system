import type { Request } from 'express';
import { badRequest } from './errors';

/** A single named route parameter as a string (Express 5 types allow string[] for wildcards). */
export function param(req: Request, name: string): string {
  const value = req.params[name];
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) {
    throw badRequest(`Invalid ${name}`);
  }
  return value;
}
