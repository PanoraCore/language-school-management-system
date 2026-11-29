import type { CreateConversationInput } from '@lsms/shared';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { saveFileAsset } from '../../lib/files';
import { contains } from '../../lib/list';
import { type Prisma, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { userRefSelect } from '../../lib/users';
import { fileSummarySelect } from '../people/files';
import { canCreateGroup, canPost, canStartDirect, directKey, isEmployee } from './rules';

const messageInclude = {
  sender: { select: userRefSelect },
  attachments: { include: { file: { select: fileSummarySelect } } },
} satisfies Prisma.MessageInclude;

/** Does this teacher teach one of the student's ACTIVE courses? */
async function teachesStudent(teacherId: string, studentId: string) {
  const row = await prisma.courseTeacher.findFirst({
    where: { teacherId, course: { enrolments: { some: { studentId, status: 'ACTIVE' } } } },
    select: { courseId: true },
  });
  return !!row;
}

/** People the user may start a direct conversation with. */
export async function listContacts(actor: AuthClaims, search?: string) {
  const searchWhere: Prisma.UserWhereInput = search
    ? { OR: [{ firstName: contains(search) }, { lastName: contains(search) }, { email: contains(search) }] }
    : {};
  const who: Prisma.UserWhereInput = isEmployee(actor.role)
    ? {}
    : {
        OR: [
          { role: { in: ['ADMIN', 'STAFF'] } },
          {
            role: 'TEACHER',
            courseTeaching: { some: { course: { enrolments: { some: { studentId: actor.sub, status: 'ACTIVE' } } } } },
          },
        ],
      };
  return prisma.user.findMany({
    where: { AND: [{ isActive: true, id: { not: actor.sub } }, who, searchWhere] },
    select: { ...userRefSelect, employeeProfile: { select: { jobTitle: true } } },
    orderBy: [{ role: 'asc' }, { firstName: 'asc' }],
    take: 50,
  });
}

async function unreadCounts(userId: string): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<{ conversationId: string; unread: bigint }[]>`
    SELECT cp."conversationId", COUNT(m.id) AS unread
    FROM conversation_participants cp
    JOIN messages m ON m."conversationId" = cp."conversationId"
      AND m."createdAt" > cp."lastReadAt" AND m."senderId" <> cp."userId" AND m."deletedAt" IS NULL
    WHERE cp."userId" = ${userId}
    GROUP BY cp."conversationId"`;
  return new Map(rows.map((r) => [r.conversationId, Number(r.unread)]));
}

export async function unreadTotal(userId: string) {
  let total = 0;
  for (const n of (await unreadCounts(userId)).values()) total += n;
  return total;
}

export async function listConversations(userId: string) {
  const [conversations, unread] = await Promise.all([
    prisma.conversation.findMany({
      where: { participants: { some: { userId } } },
      include: {
        participants: { select: { isModerator: true, user: { select: userRefSelect } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { sender: { select: userRefSelect } } },
        course: { select: { id: true, code: true, name: true } },
      },
      orderBy: { lastMessageAt: 'desc' },
    }),
    unreadCounts(userId),
  ]);
  return conversations.map(({ messages, ...c }) => ({
    ...c,
    lastMessage: messages[0] ?? null,
    unread: unread.get(c.id) ?? 0,
  }));
}

async function participantOf(conversationId: string, userId: string) {
  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    include: { conversation: true },
  });
  if (!participant) throw notFound('Conversation');
  return participant;
}

export async function getConversation(userId: string, conversationId: string) {
  await participantOf(conversationId, userId);
  return prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: {
      participants: { select: { isModerator: true, lastReadAt: true, user: { select: userRefSelect } } },
      course: { select: { id: true, code: true, name: true } },
    },
  });
}

export async function createConversation(actor: AuthClaims, input: CreateConversationInput) {
  const others = [...new Set(input.participantIds)].filter((id) => id !== actor.sub);
  if (others.length === 0) throw badRequest('Choose someone to message');
  const users = await prisma.user.findMany({ where: { id: { in: others } }, select: { id: true, role: true, isActive: true } });
  if (users.length !== others.length) throw notFound('User');
  const me = { id: actor.sub, role: actor.role, isActive: true };

  let conversationId: string;
  if (input.type === 'DIRECT') {
    const recipient = users[0];
    const shares = actor.role === 'STUDENT' && recipient.role === 'TEACHER' && (await teachesStudent(recipient.id, actor.sub));
    if (!canStartDirect(me, recipient, shares)) throw forbidden('You cannot message this person');
    const key = directKey(actor.sub, recipient.id);
    const existing = await prisma.conversation.findUnique({ where: { directKey: key } });
    conversationId =
      existing?.id ??
      (
        await prisma.conversation.create({
          data: {
            type: 'DIRECT',
            directKey: key,
            createdById: actor.sub,
            participants: { create: [{ userId: actor.sub }, { userId: recipient.id }] },
          },
        })
      ).id;
  } else {
    if (!canCreateGroup(actor.role)) throw forbidden('Students cannot create group conversations');
    if (users.some((u) => !u.isActive)) throw badRequest('Some of these people are no longer active');
    conversationId = (
      await prisma.conversation.create({
        data: {
          type: 'GROUP',
          title: input.title,
          createdById: actor.sub,
          participants: {
            create: [{ userId: actor.sub, isModerator: true }, ...others.map((userId) => ({ userId }))],
          },
        },
      })
    ).id;
  }

  const first = input.message ? await sendMessage(actor, conversationId, input.message, []) : null;
  return { conversation: await getConversation(actor.sub, conversationId), message: first };
}

export async function listMessages(userId: string, conversationId: string, opts: { before?: string; limit: number }) {
  await participantOf(conversationId, userId);
  const cursor = opts.before
    ? await prisma.message.findFirst({ where: { id: opts.before, conversationId }, select: { createdAt: true } })
    : null;
  const rows = await prisma.message.findMany({
    where: { conversationId, ...(cursor && { createdAt: { lt: cursor.createdAt } }) },
    include: messageInclude,
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
  });
  const hasMore = rows.length > opts.limit;
  return { messages: rows.slice(0, opts.limit).reverse(), hasMore };
}

/** Saves a message and returns it with the ids of everyone who should receive it in real time. */
export async function sendMessage(actor: AuthClaims, conversationId: string, body: string, files: Express.Multer.File[]) {
  const participant = await participantOf(conversationId, actor.sub);
  if (!canPost(participant.conversation.type, participant)) {
    throw forbidden('Only the course teachers can post in this conversation');
  }
  const now = new Date();
  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({ data: { conversationId, senderId: actor.sub, body, createdAt: now } });
    for (const file of files) {
      const asset = await saveFileAsset(tx, file, actor.sub);
      await tx.messageAttachment.create({ data: { messageId: created.id, fileId: asset.id } });
    }
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
    await tx.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: actor.sub } },
      data: { lastReadAt: now },
    });
    return tx.message.findUniqueOrThrow({ where: { id: created.id }, include: messageInclude });
  });
  const recipients = await prisma.conversationParticipant.findMany({ where: { conversationId }, select: { userId: true } });
  return { ...message, recipientIds: recipients.map((r) => r.userId) };
}

export async function markRead(userId: string, conversationId: string) {
  await participantOf(conversationId, userId);
  await prisma.conversationParticipant.update({
    where: { conversationId_userId: { conversationId, userId } },
    data: { lastReadAt: new Date() },
  });
}
