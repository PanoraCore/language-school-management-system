import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { Prisma } from '../generated/prisma/client';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}

/** Maps known errors to the { error: { code, message, details? } } response shape. */
export function toErrorResponse(err: unknown): { status: number; body: { error: Record<string, unknown> } } {
  if (err instanceof AppError) {
    return { status: err.status, body: { error: { code: err.code, message: err.message, details: err.details } } };
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message;
    return { status: 400, body: { error: { code: 'UPLOAD_ERROR', message } } };
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'ECONNREFUSED' || err.code === 'P1001') {
      return { status: 503, body: { error: { code: 'DB_UNAVAILABLE', message: 'The database is not reachable right now' } } };
    }
    if (err.code === 'P2002') {
      const target = (err.meta?.target as string[] | string | undefined) ?? 'field';
      return {
        status: 409,
        body: { error: { code: 'CONFLICT', message: `A record with this ${[target].flat().join(', ')} already exists` } },
      };
    }
    if (err.code === 'P2025') {
      return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Record not found' } } };
    }
    if (err.code === 'P2004') {
      return { status: 400, body: { error: { code: 'CONSTRAINT', message: 'These values are not allowed together' } } };
    }
    if (err.code === 'P2003') {
      return {
        status: 409,
        body: { error: { code: 'IN_USE', message: 'This record is referenced by other records and cannot be removed' } },
      };
    }
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return { status: 400, body: { error: { code: 'BAD_JSON', message: 'Malformed JSON body' } } };
  }
  return { status: 500, body: { error: { code: 'INTERNAL', message: 'Something went wrong' } } };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const { status, body } = toErrorResponse(err);
  if (status >= 500) logger.error({ err }, 'Unhandled error');
  res.status(status).json(body);
}
