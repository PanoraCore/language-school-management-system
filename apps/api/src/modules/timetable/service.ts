import type { HolidayInput, LessonCreateInput, LessonUpdateInput, SlotInput } from '@lsms/shared';
import { isoDay, toDate } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { type Prisma, prisma, type Tx } from '../../lib/prisma';
import { userRefSelect } from '../../lib/users';
import { type ClashCandidate, findClashes, planLessons } from './planner';

export const TX_OPTS = { timeout: 30_000, maxWait: 10_000 } as const;

// ─── Lesson generation ────────────────────────────────────────────────────────

/** Brings a course's generated lessons in line with its slots, dates and holidays. */
export async function regenerateCourseLessons(tx: Tx, courseId: string) {
  const course = await tx.course.findUniqueOrThrow({ where: { id: courseId }, select: { startDate: true, endDate: true } });
  const slots = await tx.scheduleSlot.findMany({ where: { courseId } });
  const holidays = await tx.holiday.findMany({
    where: {
      OR: [{ courseId: null }, { courseId }],
      endDate: { gte: course.startDate },
      startDate: { lte: course.endDate },
    },
  });
  const existing = await tx.lesson.findMany({
    where: { courseId },
    include: { _count: { select: { attendance: true } } },
  });

  const plan = planLessons({
    startDate: isoDay(course.startDate),
    endDate: isoDay(course.endDate),
    slots,
    holidays: holidays.map((h) => ({ id: h.id, title: h.title, startDate: isoDay(h.startDate), endDate: isoDay(h.endDate) })),
    existing: existing.map((l) => ({ ...l, date: isoDay(l.date), hasAttendance: l._count.attendance > 0 })),
  });

  if (plan.remove.length) await tx.lesson.deleteMany({ where: { id: { in: plan.remove } } });
  for (const u of plan.update) await tx.lesson.update({ where: { id: u.id }, data: u.data });
  if (plan.create.length) {
    await tx.lesson.createMany({ data: plan.create.map((d) => ({ ...d, courseId, date: toDate(d.date) })) });
  }
  return { created: plan.create.length, updated: plan.update.length, removed: plan.remove.length };
}

/** Room/teacher clashes between the given lessons and other courses' lessons. */
async function clashesFor(db: Tx | typeof prisma, candidates: ClashCandidate[]) {
  const active = candidates.filter((c) => c.roomId || c.teacherId);
  if (active.length === 0) return [];
  const others = await db.lesson.findMany({
    where: {
      status: { not: 'CANCELLED' },
      date: { in: [...new Set(active.map((c) => c.date))].map(toDate) },
      OR: [
        { roomId: { in: active.map((c) => c.roomId).filter((x): x is string => !!x) } },
        { teacherId: { in: active.map((c) => c.teacherId).filter((x): x is string => !!x) } },
      ],
    },
    select: { id: true, courseId: true, date: true, startTime: true, endTime: true, roomId: true, teacherId: true },
  });
  const clashes = findClashes(
    active,
    others.map((o) => ({ ...o, date: isoDay(o.date) })),
  ).filter((c) => !active.some((a) => a.id === c.otherLessonId));
  if (clashes.length === 0) return [];
  const courses = await db.course.findMany({
    where: { id: { in: [...new Set(clashes.map((c) => c.otherCourseId))] } },
    select: { id: true, code: true, name: true },
  });
  const byId = new Map(courses.map((c) => [c.id, c]));
  return clashes.slice(0, 50).map((c) => ({ ...c, otherCourse: byId.get(c.otherCourseId) }));
}

async function slotLessonCandidates(tx: Tx, slotId: string): Promise<ClashCandidate[]> {
  const lessons = await tx.lesson.findMany({
    where: { slotId, status: 'SCHEDULED' },
    select: { id: true, courseId: true, date: true, startTime: true, endTime: true, roomId: true, teacherId: true },
  });
  return lessons.map((l) => ({ ...l, date: isoDay(l.date) }));
}

// ─── Slots ────────────────────────────────────────────────────────────────────

const slotInclude = {
  room: { select: { id: true, name: true } },
  teacher: { select: userRefSelect },
} as const;

async function assertSlotRefs(tx: Tx, courseId: string, input: Partial<SlotInput>) {
  if (input.teacherId) {
    const teaches = await tx.courseTeacher.findUnique({
      where: { courseId_teacherId: { courseId, teacherId: input.teacherId } },
    });
    if (!teaches) throw badRequest('The slot teacher must be one of the course teachers');
  }
  if (input.roomId && !(await tx.room.findUnique({ where: { id: input.roomId } }))) throw notFound('Room');
}

export function listSlots(courseId: string) {
  return prisma.scheduleSlot.findMany({
    where: { courseId },
    include: slotInclude,
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  });
}

export async function createSlot(courseId: string, input: SlotInput) {
  return prisma.$transaction(async (tx) => {
    if (!(await tx.course.findUnique({ where: { id: courseId } }))) throw notFound('Course');
    await assertSlotRefs(tx, courseId, input);
    const slot = await tx.scheduleSlot.create({ data: { ...input, courseId }, include: slotInclude });
    const generated = await regenerateCourseLessons(tx, courseId);
    const clashes = await clashesFor(tx, await slotLessonCandidates(tx, slot.id));
    return { slot, generated, clashes };
  }, TX_OPTS);
}

export async function updateSlot(courseId: string, slotId: string, input: SlotInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.scheduleSlot.findFirst({ where: { id: slotId, courseId } });
    if (!existing) throw notFound('Slot');
    await assertSlotRefs(tx, courseId, input);
    const slot = await tx.scheduleSlot.update({ where: { id: slotId }, data: input, include: slotInclude });
    const generated = await regenerateCourseLessons(tx, courseId);
    const clashes = await clashesFor(tx, await slotLessonCandidates(tx, slot.id));
    return { slot, generated, clashes };
  }, TX_OPTS);
}

/** Removing a slot removes its future lessons; lessons with history stay as one-off lessons. */
export async function deleteSlot(courseId: string, slotId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.scheduleSlot.findFirst({ where: { id: slotId, courseId } });
    if (!existing) throw notFound('Slot');
    await tx.lesson.deleteMany({
      where: { slotId, status: { not: 'COMPLETED' }, attendance: { none: {} } },
    });
    await tx.scheduleSlot.delete({ where: { id: slotId } });
  }, TX_OPTS);
}

// ─── Lessons ──────────────────────────────────────────────────────────────────

export const lessonInclude = {
  course: { select: { id: true, code: true, name: true, level: true } },
  room: { select: { id: true, name: true } },
  teacher: { select: userRefSelect },
  _count: { select: { attendance: true } },
} satisfies Prisma.LessonInclude;

export interface LessonFilters {
  from: string;
  to: string;
  courseId?: string;
  courseIds?: string[];
  teacherId?: string;
  roomId?: string;
  includeCancelled?: boolean;
}

export function listLessons(f: LessonFilters) {
  return prisma.lesson.findMany({
    where: {
      date: { gte: toDate(f.from), lte: toDate(f.to) },
      ...(f.courseId && { courseId: f.courseId }),
      ...(f.courseIds && { courseId: { in: f.courseIds } }),
      ...(f.teacherId && { teacherId: f.teacherId }),
      ...(f.roomId && { roomId: f.roomId }),
      ...(!f.includeCancelled && { status: { not: 'CANCELLED' } }),
    },
    include: lessonInclude,
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  });
}

export async function createLesson(courseId: string, input: LessonCreateInput) {
  return prisma.$transaction(async (tx) => {
    if (!(await tx.course.findUnique({ where: { id: courseId } }))) throw notFound('Course');
    await assertSlotRefs(tx, courseId, input);
    const lesson = await tx.lesson.create({
      data: { ...input, courseId, date: toDate(input.date) },
      include: lessonInclude,
    });
    const clashes = await clashesFor(tx, [{ ...input, id: lesson.id, courseId, roomId: input.roomId ?? null, teacherId: input.teacherId ?? null }]);
    return { lesson, clashes };
  });
}

export async function updateLesson(lessonId: string, input: LessonUpdateInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.lesson.findUnique({ where: { id: lessonId } });
    if (!existing) throw notFound('Lesson');
    await assertSlotRefs(tx, existing.courseId, { teacherId: input.teacherId ?? undefined, roomId: input.roomId ?? undefined });
    const { date, status, cancelReason, ...rest } = input;
    const lesson = await tx.lesson.update({
      where: { id: lessonId },
      data: {
        ...rest,
        ...(date && { date: toDate(date) }),
        ...(status && { status }),
        ...(status === 'CANCELLED' && { cancelReason: cancelReason ?? existing.cancelReason }),
        ...(status === 'SCHEDULED' && { cancelReason: null, holidayId: null }),
      },
      include: lessonInclude,
    });
    const clashes =
      lesson.status === 'CANCELLED'
        ? []
        : await clashesFor(tx, [{ ...lesson, date: isoDay(lesson.date) }]);
    return { lesson, clashes };
  });
}

export async function deleteLesson(lessonId: string) {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, include: { _count: { select: { attendance: true } } } });
  if (!lesson) throw notFound('Lesson');
  if (lesson._count.attendance > 0) throw conflict('This lesson has attendance recorded — cancel it instead');
  await prisma.lesson.delete({ where: { id: lessonId } });
}

// ─── Holidays ─────────────────────────────────────────────────────────────────

export function listHolidays(from?: string) {
  return prisma.holiday.findMany({
    where: from ? { endDate: { gte: toDate(from) } } : {},
    include: { course: { select: { id: true, code: true, name: true } }, _count: { select: { lessons: true } } },
    orderBy: { startDate: 'asc' },
  });
}

/** Creating a holiday cancels the scheduled lessons it covers; they are linked so they can be restored. */
export async function createHoliday(input: HolidayInput) {
  const startDate = toDate(input.startDate);
  const endDate = toDate(input.endDate ?? input.startDate);
  return prisma.$transaction(async (tx) => {
    if (input.courseId && !(await tx.course.findUnique({ where: { id: input.courseId } }))) throw notFound('Course');
    const holiday = await tx.holiday.create({
      data: { title: input.title, startDate, endDate, courseId: input.courseId ?? null },
    });
    const { count } = await tx.lesson.updateMany({
      where: {
        date: { gte: startDate, lte: endDate },
        status: 'SCHEDULED',
        attendance: { none: {} },
        ...(input.courseId && { courseId: input.courseId }),
      },
      data: { status: 'CANCELLED', holidayId: holiday.id, cancelReason: input.title },
    });
    return { holiday, cancelledLessons: count };
  }, TX_OPTS);
}

export async function deleteHoliday(id: string) {
  return prisma.$transaction(async (tx) => {
    if (!(await tx.holiday.findUnique({ where: { id } }))) throw notFound('Holiday');
    const { count } = await tx.lesson.updateMany({
      where: { holidayId: id, status: 'CANCELLED' },
      data: { status: 'SCHEDULED', holidayId: null, cancelReason: null },
    });
    await tx.holiday.delete({ where: { id } });
    return { restoredLessons: count };
  }, TX_OPTS);
}
