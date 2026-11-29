import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody, AuthResponse } from '@lsms/shared';

// The access token lives only in memory (never localStorage). The refresh token is an
// httpOnly cookie the browser sends to /api/v1/auth/*, so a page reload silently restores the session.
let accessToken: string | null = null;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;

export const api = axios.create({ baseURL: '/api/v1', withCredentials: true });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing: Promise<AuthResponse> | null = null;
let sessionExpiredHandler: () => void = () => {};
export const onSessionExpired = (handler: () => void) => {
  sessionExpiredHandler = handler;
};

/** Exchanges the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<AuthResponse> {
  refreshing ??= axios
    .post<AuthResponse>('/api/v1/auth/refresh', {}, { withCredentials: true })
    .then((res) => {
      setAccessToken(res.data.accessToken);
      return res.data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// On a 401, refresh once and replay the request; if that fails the session is over.
api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
  if (error.response?.status === 401 && original && !original._retried && !original.url?.startsWith('/auth/')) {
    original._retried = true;
    try {
      await refreshSession();
      return api(original);
    } catch {
      setAccessToken(null);
      sessionExpiredHandler();
    }
  }
  throw error;
});

const bodyOf = (err: unknown) => (err instanceof AxiosError ? (err.response?.data as ApiErrorBody | undefined) : undefined);

/** A human-readable message for any error thrown by the API client. */
export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const body = bodyOf(err);
  if (body?.error?.message) return body.error.message;
  if (err instanceof AxiosError && !err.response) return 'Cannot reach the server — check your connection';
  return fallback;
}

/** Per-field validation messages returned by the API (400 VALIDATION_ERROR). */
export function fieldErrors(err: unknown): Record<string, string> {
  const details = bodyOf(err)?.error?.details as { fields?: Record<string, string> } | undefined;
  return details?.fields ?? {};
}

export const errorStatus = (err: unknown) => (err instanceof AxiosError ? err.response?.status : undefined);
