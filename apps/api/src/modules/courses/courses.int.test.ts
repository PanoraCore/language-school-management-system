import { describe, expect, it } from 'vitest';
import { addDays, isoWeekday, todayIso } from '../../lib/dates';
import { prisma } from '../../lib/prisma';
import { makeUser } from '../../test/factories';

const nextMonday = () => {
  const t = todayIso();
  return addDays(t, 8 - isoWeekday(t));
};

describe('courses, slots and lessons', () => {
  it('creates a course with several teachers and generates lessons from its slots', async () => {
    const admin = await makeUser('ADMIN');
    const [t1, t2] = [await makeUser('TEACHER'), await makeUser('TEACHER')];
    const start = nextMonday();
    const course = await admin.post('/api/v1/admin/courses').send({
      code: 'ge-b1',
      name: 'General English',
      startDate: start,
      endDate: addDays(start, 13), // two weeks
      teacherIds: [t1.id, t2.id],
      leadTeacherId: t2.id,
      maxStudents: 2,
      status: 'ACTIVE',
    });
    expect(course.status).toBe(201);
    expect(course.body.code).toBe('GE-B1');
    expect(course.body.teachers).toHaveLength(2);
    expect(course.body.teachers.find((t: { isLead: boolean }) => t.isLead).teacher.id).toBe(t2.id);

    const slot = await admin.post(`/api/v1/admin/courses/${course.body.id}/slots`).send({
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '11:00',
      teacherId: t1.id,
    });
    expect(slot.status).toBe(201);
    expect(slot.body.generated.created).toBe(2);

    // a slot teacher must teach the course
    const outsider = await makeUser('TEACHER');
    const bad = await admin
      .post(`/api/v1/admin/courses/${course.body.id}/slots`)
      .send({ dayOfWeek: 2, startTime: '09:00', endTime: '10:00', teacherId: outsider.id });
    expect(bad.status).toBe(400);

    // moving the slot updates the generated lessons
    const moved = await admin
      .put(`/api/v1/admin/courses/${course.body.id}/slots/${slot.body.slot.id}`)
      .send({ dayOfWeek: 1, startTime: '10:00', endTime: '12:00', teacherId: t1.id });
    expect(moved.body.generated.updated).toBe(2);
    const lessons = await prisma.lesson.findMany({ where: { courseId: course.body.id } });
    expect(lessons.every((l) => l.startTime === '10:00')).toBe(true);
  });

  it('enforces the class size limit and re-activates withdrawn students', async () => {
    const office = await makeUser('STAFF', { permissions: ['STUDENTS', 'COURSES'] });
    const course = await office.post('/api/v1/admin/courses').send({
      code: 'SMALL',
      name: 'Small group',
      startDate: todayIso(),
      endDate: addDays(todayIso(), 30),
      maxStudents: 1,
    });
    const [s1, s2] = [await makeUser('STUDENT'), await makeUser('STUDENT')];
    const url = `/api/v1/admin/courses/${course.body.id}/enrolments`;
    expect((await office.post(url).send({ studentId: s1.id })).status).toBe(201);
    expect((await office.post(url).send({ studentId: s1.id })).status).toBe(409); // already enrolled
    expect((await office.post(url).send({ studentId: s2.id })).status).toBe(409); // full

    expect((await office.patch(`${url}/${s1.id}`).send({ status: 'WITHDRAWN' })).status).toBe(200);
    expect((await office.post(url).send({ studentId: s2.id })).status).toBe(201); // a place freed up
    expect((await office.post(url).send({ studentId: s1.id })).status).toBe(409); // full again
  });

  it('adds enrolled students and teachers to the course conversation', async () => {
    const admin = await makeUser('ADMIN');
    const teacher = await makeUser('TEACHER');
    const student = await makeUser('STUDENT');
    const course = await admin.post('/api/v1/admin/courses').send({
      code: 'CHAT',
      name: 'Chatty',
      startDate: todayIso(),
      endDate: addDays(todayIso(), 30),
      teacherIds: [teacher.id],
    });
    await admin.post(`/api/v1/admin/courses/${course.body.id}/enrolments`).send({ studentId: student.id });
    const conv = await prisma.conversation.findUniqueOrThrow({
      where: { courseId: course.body.id },
      include: { participants: true },
    });
    expect(conv.participants.map((p) => p.userId).sort()).toEqual([teacher.id, student.id].sort());
    expect(conv.participants.find((p) => p.userId === teacher.id)?.isModerator).toBe(true);

    await admin.patch(`/api/v1/admin/courses/${course.body.id}/enrolments/${student.id}`).send({ status: 'WITHDRAWN' });
    const after = await prisma.conversationParticipant.findMany({ where: { conversationId: conv.id } });
    expect(after.map((p) => p.userId)).toEqual([teacher.id]);
  });

  it('cancels lessons for a holiday and restores them when it is removed', async () => {
    const admin = await makeUser('ADMIN');
    const start = nextMonday();
    const course = await admin.post('/api/v1/admin/courses').send({
      code: 'HOL',
      name: 'Holiday test',
      startDate: start,
      endDate: addDays(start, 20),
    });
    await admin.post(`/api/v1/admin/courses/${course.body.id}/slots`).send({ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' });

    const other = await admin.post('/api/v1/admin/courses').send({
      code: 'HOL-OTHER',
      name: 'Other course',
      startDate: start,
      endDate: addDays(start, 20),
    });
    await admin.post(`/api/v1/admin/courses/${other.body.id}/slots`).send({ dayOfWeek: 1, startTime: '12:00', endTime: '13:00' });
    const cancelledIn = (courseId: string) => prisma.lesson.count({ where: { courseId, status: 'CANCELLED' } });

    // a course-specific closure only touches that course
    const courseOnly = await admin
      .post('/api/v1/admin/timetable/holidays')
      .send({ title: 'Trip', startDate: start, courseId: course.body.id });
    expect(courseOnly.body.cancelledLessons).toBe(1);
    expect(await cancelledIn(other.body.id)).toBe(0);
    await admin.del(`/api/v1/admin/timetable/holidays/${courseOnly.body.holiday.id}`);

    // a school-wide closure touches every course (other test courses may share the date too)
    const holiday = await admin.post('/api/v1/admin/timetable/holidays').send({ title: 'Closed', startDate: addDays(start, 7) });
    expect(holiday.status).toBe(201);
    expect(holiday.body.cancelledLessons).toBeGreaterThanOrEqual(2);
    expect(await cancelledIn(course.body.id)).toBe(1);
    expect(await cancelledIn(other.body.id)).toBe(1);
    const cancelled = await prisma.lesson.findFirstOrThrow({ where: { courseId: course.body.id, status: 'CANCELLED' } });
    expect(cancelled.cancelReason).toBe('Closed');

    const removed = await admin.del(`/api/v1/admin/timetable/holidays/${holiday.body.holiday.id}`);
    expect(removed.body.restoredLessons).toBe(holiday.body.cancelledLessons);
    expect(await cancelledIn(course.body.id)).toBe(0);
    expect(await cancelledIn(other.body.id)).toBe(0);
  });

  it('reports room and teacher clashes with other courses', async () => {
    const admin = await makeUser('ADMIN');
    const teacher = await makeUser('TEACHER');
    const room = await admin.post('/api/v1/admin/timetable/rooms').send({ name: 'Room Clash' });
    const start = nextMonday();
    const mk = async (code: string) =>
      (
        await admin.post('/api/v1/admin/courses').send({
          code,
          name: code,
          startDate: start,
          endDate: addDays(start, 6),
          teacherIds: [teacher.id],
        })
      ).body.id as string;
    const [a, b] = [await mk('CLASH-A'), await mk('CLASH-B')];
    const slot = { dayOfWeek: 1, startTime: '09:00', endTime: '11:00', roomId: room.body.id, teacherId: teacher.id };
    const first = await admin.post(`/api/v1/admin/courses/${a}/slots`).send(slot);
    expect(first.body.clashes).toEqual([]);
    const second = await admin.post(`/api/v1/admin/courses/${b}/slots`).send({ ...slot, startTime: '10:00', endTime: '12:00' });
    expect(second.status).toBe(201); // clashes are warnings, not errors
    expect(second.body.clashes.map((c: { kind: string }) => c.kind).sort()).toEqual(['ROOM', 'TEACHER']);
  });

  it('refuses to delete a course with enrolments', async () => {
    const admin = await makeUser('ADMIN');
    const student = await makeUser('STUDENT');
    const course = await admin.post('/api/v1/admin/courses').send({
      code: 'KEEP',
      name: 'Keep me',
      startDate: todayIso(),
      endDate: addDays(todayIso(), 10),
    });
    await admin.post(`/api/v1/admin/courses/${course.body.id}/enrolments`).send({ studentId: student.id });
    expect((await admin.del(`/api/v1/admin/courses/${course.body.id}`)).status).toBe(409);
  });
});
