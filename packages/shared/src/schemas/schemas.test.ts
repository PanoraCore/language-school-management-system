import { describe, expect, it } from 'vitest';
import {
  calendarEventSchema,
  courseCreateSchema,
  createConversationSchema,
  employeeCreateSchema,
  employeeUpdateSchema,
  gradeWithinMax,
  invoiceCreateSchema,
  listQuerySchema,
  loginSchema,
  money,
  slotSchema,
  studentCreateSchema,
  studentUpdateSchema,
} from '../index';

describe('auth schemas', () => {
  it('normalises email to lower case', () => {
    expect(loginSchema.parse({ email: ' Admin@School.COM ', password: 'x' }).email).toBe('admin@school.com');
  });
});

describe('people schemas', () => {
  const student = { firstName: 'Ana', lastName: 'Silva', email: 'ana@x.com', password: 'Password1' };
  it('requires a strong-enough password', () => {
    expect(studentCreateSchema.safeParse({ ...student, password: 'short' }).success).toBe(false);
    expect(studentCreateSchema.safeParse({ ...student, password: 'longpassword' }).success).toBe(false);
    expect(studentCreateSchema.safeParse(student).success).toBe(true);
  });
  it('turns empty optional strings into null (so they clear on update)', () => {
    const parsed = studentCreateSchema.parse({ ...student, city: '', emergencyEmail: '' });
    expect(parsed.city).toBeNull();
    expect(parsed.emergencyEmail).toBeNull();
  });
  it('rejects STUDENT as an employee role', () => {
    const emp = { firstName: 'A', lastName: 'B', email: 'a@b.com', password: 'Password1' };
    expect(employeeCreateSchema.safeParse({ ...emp, role: 'STUDENT' }).success).toBe(false);
    expect(employeeCreateSchema.parse({ ...emp, role: 'STAFF' }).permissions).toEqual([]);
  });
});

describe('course schemas', () => {
  const course = { code: 'ge01', name: 'General English', startDate: '2026-01-05', endDate: '2026-03-27' };
  it('uppercases the code and defaults to DRAFT', () => {
    const c = courseCreateSchema.parse(course);
    expect(c.code).toBe('GE01');
    expect(c.status).toBe('DRAFT');
  });
  it('rejects end before start', () => {
    expect(courseCreateSchema.safeParse({ ...course, endDate: '2025-12-01' }).success).toBe(false);
  });
  it('requires the lead teacher to be a course teacher', () => {
    expect(courseCreateSchema.safeParse({ ...course, teacherIds: ['a'], leadTeacherId: 'b' }).success).toBe(false);
    expect(courseCreateSchema.safeParse({ ...course, teacherIds: ['a', 'b'], leadTeacherId: 'b' }).success).toBe(true);
  });
  it('validates slot times', () => {
    expect(slotSchema.safeParse({ dayOfWeek: 1, startTime: '09:00', endTime: '08:00' }).success).toBe(false);
    expect(slotSchema.safeParse({ dayOfWeek: 8, startTime: '09:00', endTime: '10:00' }).success).toBe(false);
    expect(slotSchema.safeParse({ dayOfWeek: 1, startTime: '9:00', endTime: '10:00' }).success).toBe(false);
    expect(slotSchema.safeParse({ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }).success).toBe(true);
  });
});

describe('finance schemas', () => {
  it('rejects money with more than 2dp', () => {
    expect(money.safeParse(10.555).success).toBe(false);
    expect(money.safeParse('10.55').success).toBe(true);
  });
  it('requires at least one invoice line', () => {
    expect(invoiceCreateSchema.safeParse({ studentId: 's1', lines: [] }).success).toBe(false);
  });
});

describe('grades', () => {
  it('checks score is within the max', () => {
    expect(gradeWithinMax(10, 10)).toBe(true);
    expect(gradeWithinMax(11, 10)).toBe(false);
    expect(gradeWithinMax(-1, 10)).toBe(false);
  });
});

describe('operations and messaging schemas', () => {
  it('requires a course for COURSE audience events', () => {
    const ev = { title: 'Exam', startAt: '2026-05-01T09:00:00Z', audience: 'COURSE' };
    expect(calendarEventSchema.safeParse(ev).success).toBe(false);
    expect(calendarEventSchema.safeParse({ ...ev, courseId: 'c1' }).success).toBe(true);
  });
  it('limits DIRECT conversations to one other person and requires group titles', () => {
    expect(createConversationSchema.safeParse({ type: 'DIRECT', participantIds: ['a', 'b'] }).success).toBe(false);
    expect(createConversationSchema.safeParse({ type: 'GROUP', participantIds: ['a', 'b'] }).success).toBe(false);
    expect(
      createConversationSchema.safeParse({ type: 'GROUP', participantIds: ['a', 'b'], title: 'Office' }).success,
    ).toBe(true);
  });
  it('applies list query defaults', () => {
    expect(listQuerySchema.parse({})).toEqual({ order: 'asc', page: 1, pageSize: 25 });
  });
});

describe('edit forms', () => {
  it('treats a blank password as "keep the current one" but still validates a new one', () => {
    expect(employeeUpdateSchema.parse({ firstName: 'A', password: '' }).password).toBeUndefined();
    expect(studentUpdateSchema.parse({ password: '' }).password).toBeUndefined();
    expect(employeeUpdateSchema.safeParse({ password: 'short' }).success).toBe(false);
    expect(studentUpdateSchema.parse({ password: 'NewPassw0rd' }).password).toBe('NewPassw0rd');
  });
});
