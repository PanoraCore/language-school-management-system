import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/prisma', async () => (await import('../../test/prisma-mock')).prismaModule);

const { eventVisibility } = await import('./service');

describe('eventVisibility', () => {
  it('shows office staff everything', () => {
    expect(eventVisibility('ADMIN', [])).toEqual({});
    expect(eventVisibility('STAFF', [])).toEqual({});
  });

  it('shows teachers school-wide, staff-only, and their own course events', () => {
    expect(eventVisibility('TEACHER', ['c1'])).toEqual({
      OR: [{ audience: { in: ['ALL', 'EMPLOYEES'] } }, { audience: 'COURSE', courseId: { in: ['c1'] } }],
    });
  });

  it('shows students school-wide, student and their own course events — never staff-only ones', () => {
    const where = eventVisibility('STUDENT', ['c2']);
    expect(JSON.stringify(where)).not.toContain('EMPLOYEES');
    expect(where).toEqual({
      OR: [{ audience: { in: ['ALL', 'STUDENTS'] } }, { audience: 'COURSE', courseId: { in: ['c2'] } }],
    });
  });
});
