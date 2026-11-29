import multer from 'multer';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { AppError, conflict, parse } from '../lib/errors';
import { toErrorResponse } from './error';

const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('db error', { code, clientVersion: 'test', meta });

describe('toErrorResponse', () => {
  it('passes AppErrors through', () => {
    expect(toErrorResponse(conflict('Full'))).toEqual({
      status: 409,
      body: { error: { code: 'CONFLICT', message: 'Full', details: undefined } },
    });
  });

  it('maps unique-constraint violations to 409', () => {
    const res = toErrorResponse(prismaError('P2002', { target: ['email'] }));
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('email');
  });

  it('reports an unreachable database as 503', () => {
    expect(toErrorResponse(prismaError('ECONNREFUSED')).status).toBe(503);
  });

  it('maps missing records to 404 and foreign-key failures to 409', () => {
    expect(toErrorResponse(prismaError('P2025')).status).toBe(404);
    expect(toErrorResponse(prismaError('P2003')).status).toBe(409);
  });

  it('maps upload errors to 400', () => {
    expect(toErrorResponse(new multer.MulterError('LIMIT_FILE_SIZE')).body.error.message).toBe('File is too large');
  });

  it('hides unknown errors behind a generic 500', () => {
    const res = toErrorResponse(new Error('secret stack detail'));
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});

describe('parse', () => {
  it('returns parsed data', () => {
    expect(parse(z.object({ n: z.coerce.number() }), { n: '4' })).toEqual({ n: 4 });
  });

  it('throws a 400 with the first message per field', () => {
    try {
      parse(z.object({ a: z.string().min(3), b: z.number() }), { a: 'x' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const e = err as AppError;
      expect(e.status).toBe(400);
      expect(Object.keys((e.details as { fields: object }).fields).sort()).toEqual(['a', 'b']);
    }
  });
});
