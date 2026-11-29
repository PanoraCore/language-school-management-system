import type { ListQuery, Paginated } from '@lsms/shared';

/** skip/take for Prisma from a validated list query. */
export const pageArgs = (q: Pick<ListQuery, 'page' | 'pageSize'>) => ({
  skip: (q.page - 1) * q.pageSize,
  take: q.pageSize,
});

/**
 * Maps a client sort key onto a Prisma orderBy using an allow-list, so arbitrary
 * field names from the query string never reach the database.
 */
export function sortArgs<T>(
  q: Pick<ListQuery, 'sort' | 'order'>,
  allowed: Record<string, (order: 'asc' | 'desc') => T>,
  fallback: string,
): T {
  const key = q.sort && q.sort in allowed ? q.sort : fallback;
  return allowed[key](q.order);
}

export const paginated = <T>(items: T[], total: number, q: Pick<ListQuery, 'page' | 'pageSize'>): Paginated<T> => ({
  items,
  total,
  page: q.page,
  pageSize: q.pageSize,
});

/** Case-insensitive contains filter. */
export const contains = (search: string) => ({ contains: search, mode: 'insensitive' as const });
