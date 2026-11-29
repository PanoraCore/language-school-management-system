import type { Role } from '@lsms/shared';

// Who may message whom:
//  - employees (ADMIN, STAFF, TEACHER) can message anyone who is active
//  - students can message the office (ADMIN, STAFF) and teachers of their ACTIVE courses
//  - students cannot message other students, and cannot create group conversations
//  - in a COURSE conversation only moderators (the course teachers) can post

export const isEmployee = (role: Role) => role !== 'STUDENT';

export interface Party {
  id: string;
  role: Role;
  isActive: boolean;
}

export function canStartDirect(sender: Party, recipient: Party, recipientTeachesSender: boolean): boolean {
  if (sender.id === recipient.id || !recipient.isActive) return false;
  if (isEmployee(sender.role)) return true;
  if (recipient.role === 'ADMIN' || recipient.role === 'STAFF') return true;
  if (recipient.role === 'TEACHER') return recipientTeachesSender;
  return false;
}

export const canCreateGroup = (role: Role) => isEmployee(role);

export function canPost(conversationType: 'DIRECT' | 'GROUP' | 'COURSE', participant: { isModerator: boolean }) {
  return conversationType !== 'COURSE' || participant.isModerator;
}

/** Stable key so two people only ever have one DIRECT conversation. */
export const directKey = (a: string, b: string) => [a, b].sort().join(':');
