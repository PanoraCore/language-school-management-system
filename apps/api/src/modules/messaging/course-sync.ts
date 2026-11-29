import type { Tx } from '../../lib/prisma';

/**
 * Keeps a course's announcement conversation in step with its members:
 * all course teachers plus ACTIVE students. Created lazily the first time it's needed.
 */
export async function syncCourseConversation(tx: Tx, courseId: string, actorId: string) {
  const course = await tx.course.findUnique({
    where: { id: courseId },
    select: {
      code: true,
      name: true,
      teachers: { select: { teacherId: true } },
      enrolments: { where: { status: 'ACTIVE' }, select: { studentId: true } },
      conversation: { select: { id: true, participants: { select: { userId: true } } } },
    },
  });
  if (!course) return;

  const teacherIds = course.teachers.map((t) => t.teacherId);
  const wanted = new Set([...teacherIds, ...course.enrolments.map((e) => e.studentId)]);
  const title = `${course.code} · ${course.name}`;

  let conversationId = course.conversation?.id;
  if (!conversationId) {
    if (wanted.size === 0) return; // nothing to talk about yet
    const created = await tx.conversation.create({
      data: { type: 'COURSE', courseId, title, createdById: actorId },
      select: { id: true },
    });
    conversationId = created.id;
  } else {
    await tx.conversation.update({ where: { id: conversationId }, data: { title } });
  }

  const current = new Set(course.conversation?.participants.map((p) => p.userId) ?? []);
  const toAdd = [...wanted].filter((id) => !current.has(id));
  const toRemove = [...current].filter((id) => !wanted.has(id));

  if (toAdd.length) {
    await tx.conversationParticipant.createMany({
      data: toAdd.map((userId) => ({ conversationId, userId, isModerator: teacherIds.includes(userId) })),
      skipDuplicates: true,
    });
  }
  if (toRemove.length) {
    await tx.conversationParticipant.deleteMany({ where: { conversationId, userId: { in: toRemove } } });
  }
  await tx.conversationParticipant.updateMany({
    where: { conversationId, userId: { in: teacherIds } },
    data: { isModerator: true },
  });
}
