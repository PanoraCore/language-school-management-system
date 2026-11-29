import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { changePasswordSchema, loginSchema } from '@lsms/shared';
import { config } from '../../config';
import { parse } from '../../lib/errors';
import { authenticate, authOf } from '../../middleware/auth';
import * as auth from './service';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts, try again later' } },
});

const cookieOptions = {
  httpOnly: true,
  secure: config.isProd,
  sameSite: 'lax' as const,
  path: '/api/v1/auth',
  maxAge: config.refreshTokenDays * 86_400_000,
};

const sendSession = (res: Response, session: Awaited<ReturnType<typeof auth.login>>) => {
  res.cookie(config.refreshCookieName, session.refreshToken, cookieOptions);
  res.json({ accessToken: session.accessToken, user: session.user });
};

authRouter.post('/login', loginLimiter, async (req, res) => {
  sendSession(res, await auth.login(parse(loginSchema, req.body)));
});

authRouter.post('/refresh', async (req, res) => {
  try {
    sendSession(res, await auth.refresh(req.cookies?.[config.refreshCookieName]));
  } catch (err) {
    res.clearCookie(config.refreshCookieName, { path: cookieOptions.path });
    throw err;
  }
});

authRouter.post('/logout', async (req, res) => {
  await auth.logout(req.cookies?.[config.refreshCookieName]);
  res.clearCookie(config.refreshCookieName, { path: cookieOptions.path });
  res.status(204).end();
});

authRouter.post('/change-password', authenticate, async (req, res) => {
  await auth.changePassword(authOf(req).sub, parse(changePasswordSchema, req.body));
  res.status(204).end();
});
