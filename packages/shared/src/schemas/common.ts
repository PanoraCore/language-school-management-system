import { z } from 'zod';

export const idSchema = z.string().min(1).max(64);

/** Trims and lower-cases before validating, so ' Ana@X.com ' is accepted as 'ana@x.com'. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
/** Optional email; an empty string becomes null so a saved value can be cleared. */
export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === '' ? null : v))
  .pipe(z.email().nullable())
  .optional();

/** Calendar date, 'YYYY-MM-DD'. */
export const isoDate = z.iso.date();
/** Date-time with timezone, e.g. '2026-09-29T09:00:00.000Z'. */
export const isoDateTime = z.iso.datetime({ offset: true });
/** Wall-clock time, 'HH:MM' (24h). */
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');

/** Money in GBP — non-negative, at most 2 decimal places. */
export const money = z.coerce
  .number()
  .min(0)
  .max(10_000_000)
  .refine((n) => Math.round(n * 100) === Number((n * 100).toFixed(6)), 'At most 2 decimal places');

/** Optional text; an empty string becomes null so a saved value can be cleared on update. */
export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .optional();

export const requiredText = (max = 200) => z.string().trim().min(1, 'Required').max(max);

/** Query-string boolean: accepts true/false/'true'/'false'. */
export const queryBool = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');

export const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const dateRangeQuerySchema = z.object({
  from: isoDate,
  to: isoDate,
});

/** Compare 'HH:MM' strings. */
export const isTimeBefore = (a: string, b: string) => a < b;
