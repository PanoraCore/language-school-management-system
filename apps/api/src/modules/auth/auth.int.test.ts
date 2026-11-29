import { describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma';
import { makeUser, PASSWORD, request } from '../../test/factories';

const cookieFrom = (res: { headers: Record<string, unknown> }) =>
  ([res.headers['set-cookie']].flat() as string[]).find((c) => c.startsWith('lsms_rt='))!.split(';')[0];

describe('auth', () => {
  it('has no public registration endpoint', async () => {
    const before = await prisma.user.count();
    const res = await request().post('/api/v1/auth/register').send({ email: 'x@y.z', password: 'Password1', role: 'ADMIN' });
    expect([401, 404]).toContain(res.status);
    expect(await prisma.user.count()).toBe(before);
  });

  it('logs in, returns the user and sets an httpOnly refresh cookie', async () => {
    const user = await makeUser('STAFF', { permissions: ['FINANCE'] });
    const res = await request().post('/api/v1/auth/login').send({ email: user.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ id: user.id, role: 'STAFF', permissions: ['FINANCE'] });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly/i);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const user = await makeUser('TEACHER');
    const wrong = await request().post('/api/v1/auth/login').send({ email: user.email, password: 'nope' });
    const unknown = await request().post('/api/v1/auth/login').send({ email: 'ghost@test.local', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('refuses deactivated accounts', async () => {
    const user = await makeUser('STUDENT', { isActive: false });
    const res = await request().post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
    expect(res.status).toBe(403);
  });

  it('rotates refresh tokens and treats reuse of an old one as theft', async () => {
    const user = await makeUser('TEACHER');
    const login = await request().post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
    const first = cookieFrom(login);

    const refreshed = await request().post('/api/v1/auth/refresh').set('Cookie', first);
    expect(refreshed.status).toBe(200);
    const second = cookieFrom(refreshed);
    expect(second).not.toBe(first);

    // replaying the first (now revoked) token revokes every session…
    expect((await request().post('/api/v1/auth/refresh').set('Cookie', first)).status).toBe(401);
    // …including the one that was legitimately rotated
    expect((await request().post('/api/v1/auth/refresh').set('Cookie', second)).status).toBe(401);
  });

  it('logs out by revoking the refresh token', async () => {
    const user = await makeUser('STUDENT');
    const login = await request().post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
    const cookie = cookieFrom(login);
    expect((await request().post('/api/v1/auth/logout').set('Cookie', cookie)).status).toBe(204);
    expect((await request().post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
  });

  it('changes a password after checking the current one', async () => {
    const user = await makeUser('STUDENT');
    await prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: true } });
    const bad = await user.post('/api/v1/auth/change-password').send({ currentPassword: 'wrong', newPassword: 'NewPassw0rd' });
    expect(bad.status).toBe(400);
    const ok = await user.post('/api/v1/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'NewPassw0rd' });
    expect(ok.status).toBe(204);
    const me = await user.get('/api/v1/me');
    expect(me.body.mustChangePassword).toBe(false);
    const relogin = await request().post('/api/v1/auth/login').send({ email: user.email, password: 'NewPassw0rd' });
    expect(relogin.status).toBe(200);
  });

  it('rejects requests without a token', async () => {
    expect((await request().get('/api/v1/me')).status).toBe(401);
  });
});
