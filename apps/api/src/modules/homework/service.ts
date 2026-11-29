import { type AssignmentInput, isLate, type SubmissionGradeInput } from '@lsms/shared';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { removeStoredFile, saveFileAsset } from '../../lib/files';
import { type Prisma, prisma } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { fileSummarySelect } from '../people/files';

const filesInclude = { include: { file: { select: fileSummarySelect } } } as const;

export function listAssignments(courseId: string, opts: { includeDrafts: boolean }) {
  return prisma.assignment.findMany({
    where: { courseId, ...(!opts.includeDrafts && { publishedAt: { not: null } }) },
    include: {
      files: filesInclude,
      _count: { select: { submissions: true } },
      submissions: { where: { status: 'SUBMITTED' }, select: { id: true } },
    },
    orderBy: { dueAt: 'desc' },
  });
}

export async function getAssignment(id: string) {
  const a = await prisma.assignment.findUnique({ where: { id }, include: { files: filesInclude } });
  if (!a) throw notFound('Homework');
  return a;
}

/** Teacher view: the assignment, every submission, and who hasn't submitted yet. */
export async function getAssignmentWithSubmissions(id: string) {
  const assignment = await prisma.assignment.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, code: true, name: true } },
      files: filesInclude,
      submissions: {
        include: {
          student: { select: userRefSelect },
          files: filesInclude,
          gradedBy: { select: userRefSelect },
        },
        orderBy: { submittedAt: 'asc' },
      },
    },
  });
  if (!assignment) throw notFound('Homework');
  const submitted = new Set(assignment.submissions.map((s) => s.studentId));
  const enrolments = await prisma.enrolment.findMany({
    where: { courseId: assignment.courseId, status: 'ACTIVE' },
    include: { student: { select: userRefSelect } },
    orderBy: { student: { firstName: 'asc' } },
  });
  return { ...assignment, notSubmitted: enrolments.filter((e) => !submitted.has(e.studentId)).map((e) => e.student) };
}

const assignmentData = (input: Partial<AssignmentInput>, currentlyPublished: boolean) => {
  const { dueAt, publish, ...rest } = input;
  return {
    ...rest,
    ...(dueAt && { dueAt: new Date(dueAt) }),
    ...(publish !== undefined && { publishedAt: publish ? (currentlyPublished ? undefined : new Date()) : null }),
  };
};

export async function createAssignment(courseId: string, input: AssignmentInput, files: Express.Multer.File[], actorId: string) {
  const id = await prisma.$transaction(async (tx) => {
    const a = await tx.assignment.create({
      data: { ...assignmentData(input, false), courseId, createdById: actorId } as Prisma.AssignmentUncheckedCreateInput,
    });
    for (const file of files) {
      const asset = await saveFileAsset(tx, file, actorId);
      await tx.assignmentFile.create({ data: { assignmentId: a.id, fileId: asset.id } });
    }
    return a.id;
  });
  return getAssignment(id);
}

export async function updateAssignment(id: string, input: Partial<AssignmentInput>) {
  const existing = await getAssignment(id);
  if (input.publish === false && existing.publishedAt) {
    const count = await prisma.submission.count({ where: { assignmentId: id } });
    if (count > 0) throw conflict('Students have already submitted — it can no longer be unpublished');
  }
  await prisma.assignment.update({ where: { id }, data: assignmentData(input, !!existing.publishedAt) });
  return getAssignment(id);
}

export async function deleteAssignment(id: string) {
  const a = await prisma.assignment.findUnique({
    where: { id },
    include: { _count: { select: { submissions: true } }, files: { include: { file: true } } },
  });
  if (!a) throw notFound('Homework');
  if (a._count.submissions > 0) throw conflict('Students have submitted work for this homework — it cannot be deleted');
  await prisma.$transaction([
    prisma.fileAsset.deleteMany({ where: { id: { in: a.files.map((f) => f.fileId) } } }),
    prisma.assignment.delete({ where: { id } }),
  ]);
  await Promise.all(a.files.map((f) => removeStoredFile(f.file.storageKey)));
}

export async function addAssignmentFiles(id: string, files: Express.Multer.File[], actorId: string) {
  await getAssignment(id);
  await prisma.$transaction(async (tx) => {
    for (const file of files) {
      const asset = await saveFileAsset(tx, file, actorId);
      await tx.assignmentFile.create({ data: { assignmentId: id, fileId: asset.id } });
    }
  });
  return getAssignment(id);
}

export async function removeAssignmentFile(id: string, fileId: string) {
  const link = await prisma.assignmentFile.findUnique({
    where: { assignmentId_fileId: { assignmentId: id, fileId } },
    include: { file: true },
  });
  if (!link) throw notFound('File');
  await prisma.fileAsset.delete({ where: { id: fileId } });
  await removeStoredFile(link.file.storageKey);
}

// ─── Student side ─────────────────────────────────────────────────────────────

/**
 * Creates or replaces a student's submission. Resubmitting replaces the text and files,
 * until the teacher has returned it. Late work is flagged, or refused if the homework doesn't allow it.
 */
export async function submit(
  assignmentId: string,
  studentId: string,
  text: string | null | undefined,
  files: Express.Multer.File[],
  now = new Date(),
) {
  const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!assignment || !assignment.publishedAt) throw notFound('Homework');
  const late = isLate(now, assignment.dueAt);
  if (late && !assignment.allowLate) throw conflict('The deadline for this homework has passed');
  if (!text && files.length === 0) throw conflict('Add some text or attach a file');

  const existing = await prisma.submission.findUnique({
    where: { assignmentId_studentId: { assignmentId, studentId } },
    include: { files: { include: { file: true } } },
  });
  if (existing?.status === 'RETURNED') throw conflict('This homework has already been marked');

  const submission = await prisma.$transaction(async (tx) => {
    const sub = existing
      ? await tx.submission.update({ where: { id: existing.id }, data: { text: text ?? null, submittedAt: now, isLate: late } })
      : await tx.submission.create({ data: { assignmentId, studentId, text, submittedAt: now, isLate: late } });
    if (existing && files.length > 0) {
      await tx.fileAsset.deleteMany({ where: { id: { in: existing.files.map((f) => f.fileId) } } });
    }
    for (const file of files) {
      const asset = await saveFileAsset(tx, file, studentId);
      await tx.submissionFile.create({ data: { submissionId: sub.id, fileId: asset.id } });
    }
    return sub;
  });
  if (existing && files.length > 0) await Promise.all(existing.files.map((f) => removeStoredFile(f.file.storageKey)));
  return prisma.submission.findUniqueOrThrow({ where: { id: submission.id }, include: { files: filesInclude } });
}

export async function gradeSubmission(submissionId: string, input: SubmissionGradeInput, graderId: string) {
  const sub = await prisma.submission.findUnique({ where: { id: submissionId }, include: { assignment: true } });
  if (!sub) throw notFound('Submission');
  const max = sub.assignment.maxScore?.toNumber();
  if (input.score !== undefined && max !== undefined && input.score > max) {
    throw conflict(`Score cannot be more than ${max}`);
  }
  return prisma.submission.update({
    where: { id: submissionId },
    data: { score: input.score ?? null, feedback: input.feedback ?? null, status: 'RETURNED', gradedById: graderId, gradedAt: new Date() },
    include: { student: { select: userRefSelect }, files: filesInclude },
  });
}

/** Submission belongs to a course the teacher teaches (checked by the caller) — returns its courseId. */
export async function submissionCourseId(submissionId: string) {
  const sub = await prisma.submission.findUnique({ where: { id: submissionId }, select: { assignment: { select: { courseId: true } } } });
  if (!sub) throw notFound('Submission');
  return sub.assignment.courseId;
}

/** Homework for a student across their courses, with their own submission attached. */
export function studentAssignments(studentId: string, courseIds: string[]) {
  return prisma.assignment.findMany({
    where: { courseId: { in: courseIds }, publishedAt: { not: null } },
    include: {
      course: { select: { id: true, code: true, name: true } },
      files: filesInclude,
      submissions: { where: { studentId }, include: { files: filesInclude } },
    },
    orderBy: { dueAt: 'asc' },
  });
}

export async function studentAssignment(studentId: string, assignmentId: string, courseIds: string[]) {
  const a = await prisma.assignment.findFirst({
    where: { id: assignmentId, publishedAt: { not: null } },
    include: {
      course: { select: { id: true, code: true, name: true } },
      files: filesInclude,
      submissions: { where: { studentId }, include: { files: filesInclude, gradedBy: { select: userRefSelect } } },
    },
  });
  if (!a) throw notFound('Homework');
  if (!courseIds.includes(a.courseId)) throw forbidden('You are not enrolled on this course');
  const { submissions, ...rest } = a;
  return { ...rest, submission: submissions[0] ?? null };
}
