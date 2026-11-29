import crypto from 'node:crypto';
import { config } from '../../config';
import { isEnrolled, teachesCourse } from '../../lib/access';
import { forbidden, notFound } from '../../lib/errors';
import { toDate, todayIso } from '../../lib/dates';
import { type Db, prisma } from '../../lib/prisma';
import type { AuthClaims } from '../../lib/tokens';
import { hasPermission } from '../../middleware/auth';

const ownersInclude = {
  profileOf: { select: { id: true } },
  personDocument: { select: { userId: true, user: { select: { role: true } } } },
  assignmentFile: { select: { assignment: { select: { courseId: true, publishedAt: true } } } },
  submissionFile: { select: { submission: { select: { studentId: true, assignment: { select: { courseId: true } } } } } },
  resource: { select: { courseId: true, visibleFrom: true } },
  accommodationImage: { select: { accommodationId: true } },
  expenseFile: { select: { expenseId: true } },
  messageAttachment: { select: { message: { select: { conversationId: true } } } },
} as const;

type FileWithOwners = NonNullable<Awaited<ReturnType<typeof loadFile>>>;

const loadFile = (db: Db, id: string) => db.fileAsset.findUnique({ where: { id }, include: ownersInclude });

/**
 * Decides whether a user may read a file, based on the record that owns it.
 * Kept separate from loading so the rules can be unit tested.
 */
export async function isFileAllowed(db: Db, actor: AuthClaims, file: FileWithOwners): Promise<boolean> {
  if (file.uploadedById === actor.sub || actor.role === 'ADMIN') return true;
  const isStaff = actor.role === 'STAFF';

  if (file.profileOf) return true; // avatars are visible to any signed-in user

  if (file.personDocument) {
    if (file.personDocument.userId === actor.sub) return true;
    const ownerIsStudent = file.personDocument.user.role === 'STUDENT';
    return hasPermission(actor, ownerIsStudent ? 'STUDENTS' : 'EMPLOYEES');
  }

  if (file.assignmentFile) {
    const { courseId, publishedAt } = file.assignmentFile.assignment;
    if (isStaff) return true;
    if (actor.role === 'TEACHER') return teachesCourse(db, actor.sub, courseId);
    return !!publishedAt && isEnrolled(db, actor.sub, courseId);
  }

  if (file.submissionFile) {
    const { studentId, assignment } = file.submissionFile.submission;
    if (studentId === actor.sub) return true;
    if (actor.role === 'TEACHER') return teachesCourse(db, actor.sub, assignment.courseId);
    return hasPermission(actor, 'STUDENTS');
  }

  if (file.resource) {
    const { courseId, visibleFrom } = file.resource;
    if (isStaff) return true;
    if (actor.role === 'TEACHER') return teachesCourse(db, actor.sub, courseId);
    const visible = !visibleFrom || visibleFrom <= toDate(todayIso());
    return visible && isEnrolled(db, actor.sub, courseId);
  }

  if (file.accommodationImage) {
    if (hasPermission(actor, 'ACCOMMODATION')) return true;
    if (actor.role !== 'STUDENT') return false;
    const placed = await db.placement.findFirst({
      where: { studentId: actor.sub, accommodationId: file.accommodationImage.accommodationId },
      select: { id: true },
    });
    return !!placed;
  }

  if (file.expenseFile) return hasPermission(actor, 'FINANCE');

  if (file.messageAttachment) {
    const participant = await db.conversationParticipant.findUnique({
      where: {
        conversationId_userId: { conversationId: file.messageAttachment.message.conversationId, userId: actor.sub },
      },
    });
    return !!participant;
  }

  return false; // orphaned files are only visible to their uploader (handled above)
}

export async function authorizeFile(actor: AuthClaims, fileId: string) {
  const file = await loadFile(prisma, fileId);
  if (!file) throw notFound('File');
  if (!(await isFileAllowed(prisma, actor, file))) throw forbidden('You do not have access to this file');
  return file;
}

// ─── Signed links (usable in <img src> / download links without an auth header) ───

const LINK_TTL_SECONDS = 10 * 60;
const signingKey = crypto.createHash('sha256').update(`${config.JWT_ACCESS_SECRET}:files`).digest();

const sign = (fileId: string, exp: number) =>
  crypto.createHmac('sha256', signingKey).update(`${fileId}.${exp}`).digest('base64url');

export function signedFileUrl(fileId: string, now = Date.now()) {
  const exp = Math.floor(now / 1000) + LINK_TTL_SECONDS;
  return { url: `/api/v1/files/${fileId}/content?exp=${exp}&sig=${sign(fileId, exp)}`, expiresAt: exp * 1000 };
}

export function verifySignature(fileId: string, exp: number, sig: string, now = Date.now()): boolean {
  if (!Number.isFinite(exp) || exp * 1000 < now) return false;
  const expected = Buffer.from(sign(fileId, exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}
