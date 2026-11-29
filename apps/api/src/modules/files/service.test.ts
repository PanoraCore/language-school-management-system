import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClaims } from '../../lib/tokens';
import { prismaMock, resetPrismaMock } from '../../test/prisma-mock';

vi.mock('../../lib/prisma', async () => (await import('../../test/prisma-mock')).prismaModule);

const { isFileAllowed, signedFileUrl, verifySignature } = await import('./service');

type File = Parameters<typeof isFileAllowed>[2];
const base: File = {
  id: 'f1',
  storageKey: 'x',
  originalName: 'x.pdf',
  mimeType: 'application/pdf',
  size: 1,
  uploadedById: 'uploader',
  createdAt: new Date(),
  profileOf: null,
  personDocument: null,
  assignmentFile: null,
  submissionFile: null,
  resource: null,
  accommodationImage: null,
  expenseFile: null,
  messageAttachment: null,
};
const who = (role: AuthClaims['role'], sub = 'me', permissions: AuthClaims['permissions'] = []): AuthClaims => ({
  sub,
  role,
  permissions,
});
const allowed = (actor: AuthClaims, file: Partial<File>) => isFileAllowed(prismaMock, actor, { ...base, ...file } as File);

beforeEach(() => resetPrismaMock());

describe('isFileAllowed', () => {
  it('always lets the uploader and admins in', async () => {
    expect(await allowed(who('STUDENT', 'uploader'), {})).toBe(true);
    expect(await allowed(who('ADMIN'), {})).toBe(true);
  });

  it('denies orphaned files to everyone else', async () => {
    expect(await allowed(who('STAFF', 'me', ['STUDENTS', 'FINANCE']), {})).toBe(false);
  });

  it('shows profile images to any signed-in user', async () => {
    expect(await allowed(who('STUDENT'), { profileOf: { id: 'u' } })).toBe(true);
  });

  it('limits personal documents to the owner and staff with the matching permission', async () => {
    const studentDoc = { personDocument: { userId: 'owner', user: { role: 'STUDENT' as const } } };
    expect(await allowed(who('STUDENT', 'owner'), studentDoc)).toBe(true);
    expect(await allowed(who('STUDENT', 'other'), studentDoc)).toBe(false);
    expect(await allowed(who('TEACHER'), studentDoc)).toBe(false);
    expect(await allowed(who('STAFF', 'me', ['STUDENTS']), studentDoc)).toBe(true);
    expect(await allowed(who('STAFF', 'me', ['EMPLOYEES']), studentDoc)).toBe(false);
  });

  it('lets enrolled students read resources only once visible', async () => {
    prismaMock.enrolment.findFirst.mockResolvedValue({ id: 'e' } as never);
    expect(await allowed(who('STUDENT'), { resource: { courseId: 'c', visibleFrom: null } })).toBe(true);
    expect(await allowed(who('STUDENT'), { resource: { courseId: 'c', visibleFrom: new Date('2999-01-01') } })).toBe(false);

    prismaMock.enrolment.findFirst.mockResolvedValue(null);
    expect(await allowed(who('STUDENT'), { resource: { courseId: 'c', visibleFrom: null } })).toBe(false);
  });

  it('lets teachers read resources only for courses they teach', async () => {
    prismaMock.courseTeacher.findUnique.mockResolvedValueOnce({ courseId: 'c' } as never);
    expect(await allowed(who('TEACHER'), { resource: { courseId: 'c', visibleFrom: null } })).toBe(true);
    prismaMock.courseTeacher.findUnique.mockResolvedValueOnce(null);
    expect(await allowed(who('TEACHER'), { resource: { courseId: 'c', visibleFrom: null } })).toBe(false);
  });

  it("hides unpublished homework attachments from students", async () => {
    prismaMock.enrolment.findFirst.mockResolvedValue({ id: 'e' } as never);
    expect(await allowed(who('STUDENT'), { assignmentFile: { assignment: { courseId: 'c', publishedAt: null } } })).toBe(false);
  });

  it("keeps a student's submission away from other students", async () => {
    const sub = { submissionFile: { submission: { studentId: 'author', assignment: { courseId: 'c' } } } };
    expect(await allowed(who('STUDENT', 'author'), sub)).toBe(true);
    expect(await allowed(who('STUDENT', 'classmate'), sub)).toBe(false);
  });

  it('restricts expense files to finance', async () => {
    const exp = { expenseFile: { expenseId: 'x' } };
    expect(await allowed(who('STAFF', 'me', ['FINANCE']), exp)).toBe(true);
    expect(await allowed(who('STAFF', 'me', ['STUDENTS']), exp)).toBe(false);
    expect(await allowed(who('TEACHER'), exp)).toBe(false);
  });

  it('limits message attachments to conversation participants', async () => {
    const att = { messageAttachment: { message: { conversationId: 'conv' } } };
    prismaMock.conversationParticipant.findUnique.mockResolvedValueOnce({ userId: 'me' } as never);
    expect(await allowed(who('STUDENT'), att)).toBe(true);
    prismaMock.conversationParticipant.findUnique.mockResolvedValueOnce(null);
    expect(await allowed(who('TEACHER'), att)).toBe(false);
  });
});

describe('signed file links', () => {
  it('verifies a fresh signature', () => {
    const now = Date.UTC(2026, 0, 1);
    const url = new URL(signedFileUrl('f1', now).url, 'http://x');
    const exp = Number(url.searchParams.get('exp'));
    const sig = url.searchParams.get('sig')!;
    expect(verifySignature('f1', exp, sig, now)).toBe(true);
  });

  it('rejects expired, tampered or cross-file signatures', () => {
    const now = Date.UTC(2026, 0, 1);
    const url = new URL(signedFileUrl('f1', now).url, 'http://x');
    const exp = Number(url.searchParams.get('exp'));
    const sig = url.searchParams.get('sig')!;
    expect(verifySignature('f1', exp, sig, now + 11 * 60_000)).toBe(false);
    expect(verifySignature('f2', exp, sig, now)).toBe(false);
    expect(verifySignature('f1', exp + 60, sig, now)).toBe(false);
  });
});
