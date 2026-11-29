import { type QueryKey, useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { api } from './client';

type Params = Record<string, string | number | boolean | undefined | null>;

const clean = (params?: Params) =>
  params ? Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')) : undefined;

export const apiGet = <T>(url: string, params?: Params) => api.get<T>(url, { params: clean(params) }).then((r) => r.data);

/**
 * GET with caching. The query key starts with the URL, so mutations can invalidate by URL prefix.
 * Pass url = null to wait (e.g. until an id is known).
 */
export function useGet<T>(url: string | null, params?: Params, options?: Partial<UseQueryOptions<T>>) {
  return useQuery<T>({
    queryKey: [url, clean(params)] as QueryKey,
    queryFn: () => apiGet<T>(url!, params),
    enabled: url !== null && (options?.enabled ?? true),
    ...options,
  });
}

type Method = 'post' | 'put' | 'patch' | 'delete';

/** Invalidates every cached query whose URL starts with one of the prefixes. */
export function useInvalidate() {
  const client = useQueryClient();
  return (prefixes: string[]) =>
    client.invalidateQueries({
      predicate: (q) => {
        const key = q.queryKey[0];
        return typeof key === 'string' && prefixes.some((p) => key.startsWith(p));
      },
    });
}

/**
 * A write request. `url` may depend on the variables; `invalidate` lists URL prefixes to refetch afterwards.
 * FormData bodies are sent as multipart automatically.
 */
export function useSend<TVars = unknown, TResult = unknown>(
  method: Method,
  url: string | ((vars: TVars) => string),
  opts: { invalidate?: string[]; body?: (vars: TVars) => unknown; onSuccess?: (data: TResult, vars: TVars) => void } = {},
) {
  const invalidate = useInvalidate();
  return useMutation<TResult, unknown, TVars>({
    mutationFn: async (vars) => {
      const target = typeof url === 'function' ? url(vars) : url;
      const body = opts.body ? opts.body(vars) : vars;
      const res =
        method === 'delete' ? await api.delete<TResult>(target) : await api[method]<TResult>(target, body);
      return res.data;
    },
    onSuccess: async (data, vars) => {
      if (opts.invalidate?.length) await invalidate(opts.invalidate);
      opts.onSuccess?.(data, vars);
    },
  });
}

/** Builds FormData from plain fields + files (skipping empty values). */
export function toFormData(fields: Record<string, unknown>, files: File[] = [], fileField = 'files') {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === '') continue;
    fd.append(k, typeof v === 'boolean' ? String(v) : (v as string));
  }
  for (const f of files) fd.append(fileField, f);
  return fd;
}
