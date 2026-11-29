import { Router } from 'express';
import { profileUpdateSchema } from '@lsms/shared';
import { badRequest, parse } from '../../lib/errors';
import { uploader } from '../../lib/files';
import { prisma } from '../../lib/prisma';
import { publicUserSelect } from '../../lib/users';
import { authOf, requireRole } from '../../middleware/auth';
import { getAuthUser } from '../auth/service';
import { myLeaveRouter } from '../leave/routes';
import { myMeetingsRouter } from '../meetings/routes';
import { setProfileImage } from '../people/files';
import { myTasksRouter } from '../tasks/routes';

export const meRouter = Router();

/** Session user (used by the web app on load). */
meRouter.get('/', async (req, res) => {
  res.json(await getAuthUser(authOf(req).sub));
});

meRouter.get('/profile', async (req, res) => {
  res.json(
    await prisma.user.findUniqueOrThrow({
      where: { id: authOf(req).sub },
      select: {
        ...publicUserSelect,
        employeeProfile: { select: { staffNumber: true, jobTitle: true, department: true, specialization: true, startDate: true } },
        studentProfile: {
          select: {
            studentNumber: true,
            dateOfBirth: true,
            nationality: true,
            cefrLevel: true,
            street: true,
            city: true,
            postcode: true,
            country: true,
            emergencyName: true,
            emergencyPhone: true,
          },
        },
      },
    }),
  );
});

meRouter.patch('/profile', async (req, res) => {
  const data = parse(profileUpdateSchema, req.body);
  await prisma.user.update({ where: { id: authOf(req).sub }, data });
  res.status(204).end();
});

meRouter.post('/image', uploader('image').single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Choose an image to upload');
  const me = authOf(req).sub;
  res.json(await setProfileImage(me, req.file, me));
});

// Employee self-service
const employeesOnly = requireRole('ADMIN', 'STAFF', 'TEACHER');
meRouter.use('/meetings', employeesOnly, myMeetingsRouter);
meRouter.use('/tasks', employeesOnly, myTasksRouter);
meRouter.use('/leave', employeesOnly, myLeaveRouter);
