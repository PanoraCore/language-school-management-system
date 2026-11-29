import { type AssessmentInput, type GradesInput, gradeWithinMax, weightedAverage } from '@lsms/shared';
import { toDate } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';

const studentSelect = { ...userRefSelect, studentProfile: { select: { studentNumber: true } } } as const;

export function listAssessments(courseId: string, publishedOnly = false) {
  return prisma.assessment.findMany({
    where: { courseId, ...(publishedOnly && { resultsPublished: true }) },
    include: { _count: { select: { grades: true } } },
    orderBy: { date: 'asc' },
  });
}

export async function getAssessment(id: string) {
  const a = await prisma.assessment.findUnique({ where: { id } });
  if (!a) throw notFound('Assessment');
  return a;
}

export function createAssessment(courseId: string, input: AssessmentInput, actorId: string) {
  return prisma.assessment.create({ data: { ...input, date: toDate(input.date), courseId, createdById: actorId } });
}

export async function updateAssessment(id: string, input: Partial<AssessmentInput>) {
  const existing = await getAssessment(id);
  if (input.maxScore !== undefined && input.maxScore < existing.maxScore.toNumber()) {
    const over = await prisma.grade.count({ where: { assessmentId: id, score: { gt: input.maxScore } } });
    if (over > 0) throw conflict(`${over} grades are above the new maximum score`);
  }
  const { date, ...rest } = input;
  return prisma.assessment.update({ where: { id }, data: { ...rest, ...(date && { date: toDate(date) }) } });
}

export async function deleteAssessment(id: string) {
  const a = await prisma.assessment.findUnique({ where: { id }, include: { _count: { select: { grades: true } } } });
  if (!a) throw notFound('Assessment');
  if (a._count.grades > 0) throw conflict('Grades have been entered for this assessment — remove them first');
  await prisma.assessment.delete({ where: { id } });
}

/** Grade matrix for a course: students × assessments, plus each student's weighted average. */
export async function getGradebook(courseId: string) {
  const [assessments, enrolments, grades] = await Promise.all([
    prisma.assessment.findMany({ where: { courseId }, orderBy: { date: 'asc' } }),
    prisma.enrolment.findMany({
      where: { courseId, status: { not: 'WITHDRAWN' } },
      include: { student: { select: studentSelect } },
      orderBy: [{ student: { firstName: 'asc' } }, { student: { lastName: 'asc' } }],
    }),
    prisma.grade.findMany({ where: { assessment: { courseId } } }),
  ]);
  const byAssessment = new Map(assessments.map((a) => [a.id, a]));
  return {
    assessments,
    students: enrolments.map((e) => {
      const mine = grades.filter((g) => g.studentId === e.studentId);
      return {
        student: e.student,
        enrolmentStatus: e.status,
        grades: Object.fromEntries(mine.map((g) => [g.assessmentId, g])),
        average: weightedAverage(
          mine.map((g) => {
            const a = byAssessment.get(g.assessmentId)!;
            return { score: g.score.toNumber(), maxScore: a.maxScore.toNumber(), weight: a.weight.toNumber() };
          }),
        ),
      };
    }),
  };
}

export async function saveGrades(assessmentId: string, input: GradesInput, graderId: string) {
  const assessment = await getAssessment(assessmentId);
  const max = assessment.maxScore.toNumber();
  const bad = input.grades.filter((g) => !gradeWithinMax(g.score, max));
  if (bad.length) {
    throw badRequest(`Scores must be between 0 and ${max}`, {
      fields: Object.fromEntries(bad.map((g) => [g.studentId, `Must be 0–${max}`])),
    });
  }
  const studentIds = input.grades.map((g) => g.studentId);
  if (new Set(studentIds).size !== studentIds.length) throw badRequest('Each student can only appear once');
  const enrolled = await prisma.enrolment.count({
    where: { courseId: assessment.courseId, studentId: { in: studentIds }, status: { not: 'WITHDRAWN' } },
  });
  if (enrolled !== studentIds.length) throw badRequest('Some students are not enrolled on this course');

  await prisma.$transaction(
    input.grades.map((g) => {
      const data = { score: g.score, cefrLevel: g.cefrLevel ?? null, comment: g.comment ?? null, gradedById: graderId };
      return prisma.grade.upsert({
        where: { assessmentId_studentId: { assessmentId, studentId: g.studentId } },
        create: { assessmentId, studentId: g.studentId, ...data },
        update: data,
      });
    }),
  );
  return getGradebook(assessment.courseId);
}

/**
 * A student's grades grouped by course. Students only ever see published results;
 * staff views pass publishedOnly = false.
 */
export async function studentGrades(studentId: string, opts: { publishedOnly: boolean; courseIds?: string[] }) {
  const enrolments = await prisma.enrolment.findMany({
    where: { studentId, status: { not: 'WITHDRAWN' }, ...(opts.courseIds && { courseId: { in: opts.courseIds } }) },
    include: {
      course: {
        select: {
          id: true,
          code: true,
          name: true,
          level: true,
          assessments: {
            where: opts.publishedOnly ? { resultsPublished: true } : {},
            orderBy: { date: 'asc' },
            include: { grades: { where: { studentId }, include: { gradedBy: { select: userRefSelect } } } },
          },
        },
      },
    },
    orderBy: { enrolledAt: 'desc' },
  });
  return enrolments.map(({ course }) => {
    const rows = course.assessments.map(({ grades, ...a }) => ({ ...a, grade: grades[0] ?? null }));
    return {
      course: { id: course.id, code: course.code, name: course.name, level: course.level },
      assessments: rows,
      average: weightedAverage(
        rows
          .filter((r) => r.grade)
          .map((r) => ({ score: r.grade!.score.toNumber(), maxScore: r.maxScore.toNumber(), weight: r.weight.toNumber() })),
      ),
    };
  });
}
