import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config';
import { logger } from './lib/logger';
import { authenticate } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error';
import { adminRouter } from './modules/admin/routes';
import { authRouter } from './modules/auth/routes';
import { calendarRouter } from './modules/calendar/routes';
import { filesRouter } from './modules/files/routes';
import { meRouter } from './modules/me/routes';
import { messagingRouter } from './modules/messaging/routes';
import { studentRouter } from './modules/student/routes';
import { teacherRouter } from './modules/teacher/routes';

/** Builds the Express app without listening, so tests can drive it with Supertest. */
export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (!config.isTest) app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/v1/health' } }));

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.use('/auth', authRouter);
  api.use('/files', filesRouter); // signed content links work without a bearer token
  api.use(authenticate);
  api.use('/me', meRouter);
  api.use('/calendar', calendarRouter);
  api.use('/messages', messagingRouter);
  api.use('/admin', adminRouter);
  api.use('/teacher', teacherRouter);
  api.use('/student', studentRouter);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
