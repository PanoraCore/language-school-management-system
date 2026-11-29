import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../test/server';
import { api, errorMessage, fieldErrors, getAccessToken, onSessionExpired, setAccessToken } from './client';

const API = '/api/v1';

beforeEach(() => setAccessToken(null));

describe('api client', () => {
  it('sends the access token and silently refreshes it once on 401', async () => {
    setAccessToken('expired');
    const seen: (string | null)[] = [];
    server.use(
      http.get(`${API}/me`, ({ request }) => {
        const auth = request.headers.get('authorization');
        seen.push(auth);
        return auth === 'Bearer fresh'
          ? HttpResponse.json({ ok: true })
          : HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'expired' } }, { status: 401 });
      }),
      http.post(`${API}/auth/refresh`, () => HttpResponse.json({ accessToken: 'fresh', user: {} })),
    );
    const res = await api.get('/me');
    expect(res.data).toEqual({ ok: true });
    expect(seen).toEqual(['Bearer expired', 'Bearer fresh']);
    expect(getAccessToken()).toBe('fresh');
  });

  it('shares one refresh between concurrent 401s', async () => {
    setAccessToken('expired');
    let refreshes = 0;
    server.use(
      http.get(`${API}/a`, ({ request }) =>
        request.headers.get('authorization') === 'Bearer fresh' ? HttpResponse.json(1) : new HttpResponse(null, { status: 401 }),
      ),
      http.post(`${API}/auth/refresh`, () => {
        refreshes++;
        return HttpResponse.json({ accessToken: 'fresh', user: {} });
      }),
    );
    await Promise.all([api.get('/a'), api.get('/a'), api.get('/a')]);
    expect(refreshes).toBe(1);
  });

  it('ends the session when the refresh fails', async () => {
    const expired = vi.fn();
    onSessionExpired(expired);
    server.use(
      http.get(`${API}/me`, () => new HttpResponse(null, { status: 401 })),
      http.post(`${API}/auth/refresh`, () => new HttpResponse(null, { status: 401 })),
    );
    await expect(api.get('/me')).rejects.toBeTruthy();
    expect(expired).toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
  });

  it('extracts messages and field errors from API errors', async () => {
    server.use(
      http.post(`${API}/x`, () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid', details: { fields: { email: 'Invalid email' } } } },
          { status: 400 },
        ),
      ),
    );
    const err = await api.post('/x').catch((e) => e);
    expect(errorMessage(err)).toBe('Some fields are invalid');
    expect(fieldErrors(err)).toEqual({ email: 'Invalid email' });
    expect(errorMessage(new Error('boom'), 'Fallback')).toBe('Fallback');
  });
});
