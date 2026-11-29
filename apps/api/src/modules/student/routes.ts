import { param } from '../../lib/http';
import { Router } from 'express';
import { dateRangeQuerySchema, submissionSchema } from '@lsms/shared';
import { assertEnrolled, courseIdsOfStudent } from '../../lib/access';
import { parse } from '../../lib/errors';
import { discardUploads, requestFiles, uploader } from '../../lib/files';
import { prisma } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { authOf, requireRole } from '../../middleware/auth';
import { studentAttendance } from '../attendance/service';
import { studentDashboard } from '../dashboard/service';
import { studentGrades } from '../grades/service';
import * as homework from '../homework/service';
import { listResources } from '../resources/service';
import { importantDates, personalTimetable } from '../timetable/personal';

export const studentRouter = Router();
studentRouter.use(requireRole('STUDENT'));

const myCourseIds = (studentId: string) => courseIdsOfStudent(prisma, studentId);

studentRouter.get('/dashboard', async (req, res) => {
  res.json(await studentDashboard(authOf(req)));
});

studentRouter.get('/courses', async (req, res) => {
  res.json(
    await prisma.enrolment.findMany({
      where: { studentId: authOf(req).sub, status: { in: ['ACTIVE', 'COMPLETED'] } },
      include: {
        course: {
          select: {
            id: true,
            code: true,
            name: true,
            level: true,
            description: true,
            startDate: true,
            endDate: true,
            status: true,
            teachers: { select: { isLead: true, teacher: { select: userRefSelect } } },
            slots: {
              select: { dayOfWeek: true, startTime: true, endTime: true, room: { select: { name: true } } },
              orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
            },
          },
        },
      },
      orderBy: [{ status: 'asc' }, { enrolledAt: 'desc' }],
    }),
  );
});

studentRouter.get('/courses/:courseId', async (req, res) => {
  const me = authOf(req).sub;
  await assertEnrolled(prisma, me, param(req, 'courseId'));
  const course = await prisma.course.findUniqueOrThrow({
    where: { id: param(req, 'courseId') },
    select: {
      id: true,
      code: true,
      name: true,
      level: true,
      description: true,
      startDate: true,
      endDate: true,
      status: true,
      teachers: { select: { isLead: true, teacher: { select: userRefSelect } } },
      slots: {
        select: { dayOfWeek: true, startTime: true, endTime: true, room: { select: { name: true } } },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      },
      assessments: { select: { id: true, title: true, type: true, date: true }, orderBy: { date: 'asc' } },
    },
  });
  res.json(course);
});

studentRouter.get('/courses/:courseId/resources', async (req, res) => {
  await assertEnrolled(prisma, authOf(req).sub, param(req, 'courseId'));
  res.json(await listResources([param(req, 'courseId')], { visibleOnly: true }));
});

studentRouter.get('/resources', async (req, res) => {
  res.json(await listResources(await myCourseIds(authOf(req).sub), { visibleOnly: true }));
});

studentRouter.get('/assignments', async (req, res) => {
  const me = authOf(req).sub;
  const rows = await homework.studentAssignments(me, await myCourseIds(me));
  res.json(rows.map(({ submissions, ...a }) => ({ ...a, submission: submissions[0] ?? null })));
});

studentRouter.get('/assignments/:id', async (req, res) => {
  const me = authOf(req).sub;
  res.json(await homework.studentAssignment(me, param(req, 'id'), await myCourseIds(me)));
});

studentRouter.post('/assignments/:id/submission', uploader('document').array('files', 5), async (req, res) => {
  const files = requestFiles(req);
  const me = authOf(req).sub;
  try {
    await homework.studentAssignment(me, param(req, 'id'), await courseIdsOfStudent(prisma, me, true));
    const { text } = parse(submissionSchema, req.body);
    res.status(201).json(await homework.submit(param(req, 'id'), me, text, files));
  } catch (err) {
    await discardUploads(files);
    throw err;
  }
});

studentRouter.get('/grades', async (req, res) => {
  res.json(await studentGrades(authOf(req).sub, { publishedOnly: true }));
});

studentRouter.get('/attendance', async (req, res) => {
  res.json(await studentAttendance(authOf(req).sub));
});

studentRouter.get('/timetable', async (req, res) => {
  const { from, to } = parse(dateRangeQuerySchema, req.query);
  res.json(await personalTimetable(authOf(req), from, to));
});

studentRouter.get('/important-dates', async (req, res) => {
  const { from, to } = parse(dateRangeQuerySchema, req.query);
  res.json(await importantDates(authOf(req), from, to));
});
