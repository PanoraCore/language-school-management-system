import { param } from '../../lib/http';
import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  assessmentSchema,
  assessmentUpdateSchema,
  assignmentSchema,
  assignmentUpdateSchema,
  attendanceMarkSchema,
  dateRangeQuerySchema,
  gradesSchema,
  resourceSchema,
  submissionGradeSchema,
} from '@lsms/shared';
import { assertTeachesCourse, courseIdsTaughtBy } from '../../lib/access';
import { badRequest, forbidden, notFound, parse } from '../../lib/errors';
import { discardUploads, requestFiles, uploader } from '../../lib/files';
import { prisma } from '../../lib/prisma';
import { publicUserSelect, userRefSelect } from '../../lib/users';
import { authOf, requireRole } from '../../middleware/auth';
import * as attendance from '../attendance/service';
import { getCourse } from '../courses/service';
import { teacherDashboard } from '../dashboard/service';
import * as grades from '../grades/service';
import * as homework from '../homework/service';
import * as resources from '../resources/service';
import { personalTimetable } from '../timetable/personal';
import { listLessons } from '../timetable/service';

export const teacherRouter = Router();
teacherRouter.use(requireRole('TEACHER'));

/** Throws 403 unless the signed-in teacher teaches the course. */
const guard = (req: Request, courseId: string) => assertTeachesCourse(prisma, authOf(req).sub, courseId);

async function courseOf<T extends { courseId: string }>(req: Request, find: Promise<T | null>, what: string) {
  const row = await find;
  if (!row) throw notFound(what);
  await guard(req, row.courseId);
  return row;
}

/** Runs a handler that received uploads, deleting the files from disk if it fails. */
async function withUploads<T>(files: Express.Multer.File[], fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    await discardUploads(files);
    throw err;
  }
}

teacherRouter.get('/dashboard', async (req, res) => {
  res.json(await teacherDashboard(authOf(req)));
});

teacherRouter.get('/timetable', async (req, res) => {
  const { from, to } = parse(dateRangeQuerySchema, req.query);
  res.json(await personalTimetable(authOf(req), from, to));
});

// ─── Courses & students ───────────────────────────────────────────────────────

teacherRouter.get('/courses', async (req, res) => {
  const ids = await courseIdsTaughtBy(prisma, authOf(req).sub);
  res.json(
    await prisma.course.findMany({
      where: { id: { in: ids } },
      include: {
        teachers: { select: { isLead: true, teacher: { select: userRefSelect } } },
        slots: { include: { room: { select: { name: true } } }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
        _count: { select: { enrolments: { where: { status: 'ACTIVE' } }, assignments: true, resources: true } },
      },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
    }),
  );
});

teacherRouter.get('/courses/:courseId', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res.json(await getCourse(param(req, 'courseId')));
});

teacherRouter.get('/courses/:courseId/lessons', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  const { from, to } = parse(dateRangeQuerySchema, req.query);
  res.json(await listLessons({ from, to, courseId: param(req, 'courseId'), includeCancelled: true }));
});

/** A student on one of my courses: contact basics, attendance and grades for my courses only. */
teacherRouter.get('/students/:studentId', async (req, res) => {
  const me = authOf(req).sub;
  const myCourses = await courseIdsTaughtBy(prisma, me);
  const shared = await prisma.enrolment.findMany({
    where: { studentId: param(req, 'studentId'), courseId: { in: myCourses } },
    include: { course: { select: { id: true, code: true, name: true } } },
  });
  if (shared.length === 0) throw forbidden('This student is not on any of your courses');
  const courseIds = shared.map((e) => e.courseId);
  const [student, att, gradeRows] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: param(req, 'studentId') },
      select: {
        ...publicUserSelect,
        studentProfile: { select: { studentNumber: true, cefrLevel: true, nationality: true, firstLanguage: true } },
      },
    }),
    attendance.studentAttendance(param(req, 'studentId'), courseIds),
    grades.studentGrades(param(req, 'studentId'), { publishedOnly: false, courseIds }),
  ]);
  res.json({ student, enrolments: shared, attendance: att, grades: gradeRows });
});

// ─── Attendance ───────────────────────────────────────────────────────────────

teacherRouter.get('/lessons/:lessonId/register', async (req, res) => {
  await courseOf(req, prisma.lesson.findUnique({ where: { id: param(req, 'lessonId') } }), 'Lesson');
  res.json(await attendance.getRegister(param(req, 'lessonId')));
});

teacherRouter.put('/lessons/:lessonId/attendance', async (req, res) => {
  await courseOf(req, prisma.lesson.findUnique({ where: { id: param(req, 'lessonId') } }), 'Lesson');
  res.json(await attendance.markAttendance(param(req, 'lessonId'), parse(attendanceMarkSchema, req.body), authOf(req).sub));
});

teacherRouter.patch('/lessons/:lessonId', async (req, res) => {
  await courseOf(req, prisma.lesson.findUnique({ where: { id: param(req, 'lessonId') } }), 'Lesson');
  const { topic } = parse(z.object({ topic: z.string().trim().max(200) }), req.body);
  res.json(await prisma.lesson.update({ where: { id: param(req, 'lessonId') }, data: { topic: topic || null } }));
});

teacherRouter.get('/courses/:courseId/attendance', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res.json(await attendance.courseAttendanceSummary(param(req, 'courseId')));
});

// ─── Assessments & grades ─────────────────────────────────────────────────────

teacherRouter.get('/courses/:courseId/assessments', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res.json(await grades.listAssessments(param(req, 'courseId')));
});

teacherRouter.post('/courses/:courseId/assessments', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res
    .status(201)
    .json(await grades.createAssessment(param(req, 'courseId'), parse(assessmentSchema, req.body), authOf(req).sub));
});

teacherRouter.patch('/assessments/:id', async (req, res) => {
  await courseOf(req, prisma.assessment.findUnique({ where: { id: param(req, 'id') } }), 'Assessment');
  res.json(await grades.updateAssessment(param(req, 'id'), parse(assessmentUpdateSchema, req.body)));
});

teacherRouter.delete('/assessments/:id', async (req, res) => {
  await courseOf(req, prisma.assessment.findUnique({ where: { id: param(req, 'id') } }), 'Assessment');
  await grades.deleteAssessment(param(req, 'id'));
  res.status(204).end();
});

teacherRouter.get('/courses/:courseId/gradebook', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res.json(await grades.getGradebook(param(req, 'courseId')));
});

teacherRouter.put('/assessments/:id/grades', async (req, res) => {
  await courseOf(req, prisma.assessment.findUnique({ where: { id: param(req, 'id') } }), 'Assessment');
  res.json(await grades.saveGrades(param(req, 'id'), parse(gradesSchema, req.body), authOf(req).sub));
});

// ─── Homework ─────────────────────────────────────────────────────────────────

teacherRouter.get('/courses/:courseId/assignments', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res.json(await homework.listAssignments(param(req, 'courseId'), { includeDrafts: true }));
});

teacherRouter.post('/courses/:courseId/assignments', uploader('document').array('files', 10), async (req, res) => {
  const files = requestFiles(req);
  const created = await withUploads(files, async () => {
    await guard(req, param(req, 'courseId'));
    return homework.createAssignment(param(req, 'courseId'), parse(assignmentSchema, req.body), files, authOf(req).sub);
  });
  res.status(201).json(created);
});

teacherRouter.get('/assignments/:id', async (req, res) => {
  await courseOf(req, prisma.assignment.findUnique({ where: { id: param(req, 'id') } }), 'Homework');
  res.json(await homework.getAssignmentWithSubmissions(param(req, 'id')));
});

teacherRouter.patch('/assignments/:id', async (req, res) => {
  await courseOf(req, prisma.assignment.findUnique({ where: { id: param(req, 'id') } }), 'Homework');
  res.json(await homework.updateAssignment(param(req, 'id'), parse(assignmentUpdateSchema, req.body)));
});

teacherRouter.delete('/assignments/:id', async (req, res) => {
  await courseOf(req, prisma.assignment.findUnique({ where: { id: param(req, 'id') } }), 'Homework');
  await homework.deleteAssignment(param(req, 'id'));
  res.status(204).end();
});

teacherRouter.post('/assignments/:id/files', uploader('document').array('files', 10), async (req, res) => {
  const files = requestFiles(req);
  const updated = await withUploads(files, async () => {
    if (files.length === 0) throw badRequest('Choose at least one file');
    await courseOf(req, prisma.assignment.findUnique({ where: { id: param(req, 'id') } }), 'Homework');
    return homework.addAssignmentFiles(param(req, 'id'), files, authOf(req).sub);
  });
  res.status(201).json(updated);
});

teacherRouter.delete('/assignments/:id/files/:fileId', async (req, res) => {
  await courseOf(req, prisma.assignment.findUnique({ where: { id: param(req, 'id') } }), 'Homework');
  await homework.removeAssignmentFile(param(req, 'id'), param(req, 'fileId'));
  res.status(204).end();
});

teacherRouter.patch('/submissions/:id', async (req, res) => {
  await guard(req, await homework.submissionCourseId(param(req, 'id')));
  res.json(await homework.gradeSubmission(param(req, 'id'), parse(submissionGradeSchema, req.body), authOf(req).sub));
});

// ─── Learning resources ───────────────────────────────────────────────────────

teacherRouter.get('/courses/:courseId/resources', async (req, res) => {
  await guard(req, param(req, 'courseId'));
  res.json(await resources.listResources([param(req, 'courseId')], { visibleOnly: false }));
});

teacherRouter.post('/courses/:courseId/resources', uploader('document').single('file'), async (req, res) => {
  const files = requestFiles(req);
  const created = await withUploads(files, async () => {
    await guard(req, param(req, 'courseId'));
    return resources.createResource(param(req, 'courseId'), parse(resourceSchema, req.body), req.file, authOf(req).sub);
  });
  res.status(201).json(created);
});

teacherRouter.patch('/resources/:id', async (req, res) => {
  await courseOf(req, prisma.resource.findUnique({ where: { id: param(req, 'id') } }), 'Resource');
  res.json(await resources.updateResource(param(req, 'id'), parse(resourceSchema.partial(), req.body)));
});

teacherRouter.delete('/resources/:id', async (req, res) => {
  await courseOf(req, prisma.resource.findUnique({ where: { id: param(req, 'id') } }), 'Resource');
  await resources.deleteResource(param(req, 'id'));
  res.status(204).end();
});
