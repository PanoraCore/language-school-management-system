import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import type { AuthUser, Permission, Role } from '@lsms/shared';
import { setAccessToken } from '../api/client';
import { AppRoutes } from '../app/AppRoutes';
import { makeQueryClient, Providers } from '../app/Providers';
import { server } from './server';

export const API = '/api/v1';

export function makeAuthUser(role: Role, overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: `${role.toLowerCase()}-1`,
    email: `${role.toLowerCase()}@school.test`,
    role,
    firstName: role === 'STUDENT' ? 'Ana' : role === 'TEACHER' ? 'Sarah' : 'Alex',
    lastName: 'Tester',
    profileImageId: null,
    permissions: [] as Permission[],
    mustChangePassword: false,
    ...overrides,
  };
}

/** Pretends there's a signed-in session (the silent refresh on load succeeds). */
export function mockSession(user: AuthUser | null) {
  server.use(
    http.post(`${API}/auth/refresh`, () =>
      user ? HttpResponse.json({ accessToken: 'test-token', user }) : HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'No session' } }, { status: 401 }),
    ),
    http.get(`${API}/messages/unread-count`, () => HttpResponse.json({ unread: 0 })),
    http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  );
}

/** Renders the whole app (routes + providers) at a URL, with the given session. */
export function renderApp(path: string, user: AuthUser | null) {
  setAccessToken(null);
  mockSession(user);
  const client = makeQueryClient();
  client.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Providers client={client}>
        <AppRoutes />
      </Providers>
    </MemoryRouter>,
  );
}

/** Renders a single component with providers (signed in as `user`) at a URL. */
export function renderWithProviders(ui: ReactElement, { user = makeAuthUser('ADMIN'), path = '/' }: { user?: AuthUser | null; path?: string } = {}) {
  setAccessToken(null);
  mockSession(user);
  const client = makeQueryClient();
  client.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Providers client={client}>{ui}</Providers>
    </MemoryRouter>,
  );
}

export const userRef = (id: string, firstName: string, lastName: string, role: Role = 'STUDENT') => ({
  id,
  firstName,
  lastName,
  role,
  profileImageId: null,
});
