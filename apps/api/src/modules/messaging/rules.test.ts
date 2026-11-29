import { describe, expect, it } from 'vitest';
import { canCreateGroup, canPost, canStartDirect, directKey, type Party } from './rules';

const p = (id: string, role: Party['role'], isActive = true): Party => ({ id, role, isActive });

describe('canStartDirect', () => {
  it('lets employees message anyone active', () => {
    for (const role of ['ADMIN', 'STAFF', 'TEACHER'] as const) {
      expect(canStartDirect(p('a', role), p('s', 'STUDENT'), false)).toBe(true);
      expect(canStartDirect(p('a', role), p('t', 'TEACHER'), false)).toBe(true);
    }
  });

  it('lets students message the office', () => {
    expect(canStartDirect(p('s', 'STUDENT'), p('a', 'ADMIN'), false)).toBe(true);
    expect(canStartDirect(p('s', 'STUDENT'), p('o', 'STAFF'), false)).toBe(true);
  });

  it('lets students message only their own teachers', () => {
    expect(canStartDirect(p('s', 'STUDENT'), p('t', 'TEACHER'), true)).toBe(true);
    expect(canStartDirect(p('s', 'STUDENT'), p('t', 'TEACHER'), false)).toBe(false);
  });

  it('never lets students message other students', () => {
    expect(canStartDirect(p('s1', 'STUDENT'), p('s2', 'STUDENT'), true)).toBe(false);
  });

  it('refuses inactive recipients and messaging yourself', () => {
    expect(canStartDirect(p('a', 'ADMIN'), p('x', 'TEACHER', false), false)).toBe(false);
    expect(canStartDirect(p('a', 'ADMIN'), p('a', 'ADMIN'), false)).toBe(false);
  });
});

describe('groups and course channels', () => {
  it('only employees create groups', () => {
    expect(canCreateGroup('TEACHER')).toBe(true);
    expect(canCreateGroup('STUDENT')).toBe(false);
  });
  it('only moderators post in course conversations', () => {
    expect(canPost('COURSE', { isModerator: false })).toBe(false);
    expect(canPost('COURSE', { isModerator: true })).toBe(true);
    expect(canPost('DIRECT', { isModerator: false })).toBe(true);
  });
  it('builds an order-independent direct key', () => {
    expect(directKey('b', 'a')).toBe(directKey('a', 'b'));
  });
});
