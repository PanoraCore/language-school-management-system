import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SOCKET_EVENTS } from '@lsms/shared';
import { attachSocketServer, closeSocketServer } from '../../realtime/socket';
import { app, enrol, makeCourse, makeUser } from '../../test/factories';

describe('messaging rules', () => {
  it('lets a student message their own teacher and the office, but not other students or teachers', async () => {
    const teacher = await makeUser('TEACHER');
    const otherTeacher = await makeUser('TEACHER');
    const office = await makeUser('STAFF');
    const student = await makeUser('STUDENT');
    const classmate = await makeUser('STUDENT');
    const course = await makeCourse([teacher.id]);
    await enrol(course.id, student.id);

    const dm = (to: string) => student.post('/api/v1/messages/conversations').send({ type: 'DIRECT', participantIds: [to], message: 'Hi' });
    expect((await dm(teacher.id)).status).toBe(201);
    expect((await dm(office.id)).status).toBe(201);
    expect((await dm(otherTeacher.id)).status).toBe(403);
    expect((await dm(classmate.id)).status).toBe(403);

    const group = await student
      .post('/api/v1/messages/conversations')
      .send({ type: 'GROUP', title: 'Study group', participantIds: [classmate.id] });
    expect(group.status).toBe(403);

    const contacts = await student.get('/api/v1/messages/contacts');
    const ids = contacts.body.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining([teacher.id, office.id]));
    expect(ids).not.toContain(classmate.id);
    expect(ids).not.toContain(otherTeacher.id);
  });

  it('reuses the existing direct conversation and tracks unread counts', async () => {
    const teacher = await makeUser('TEACHER');
    const admin = await makeUser('ADMIN');
    const first = await admin.post('/api/v1/messages/conversations').send({ type: 'DIRECT', participantIds: [teacher.id], message: 'One' });
    const again = await admin.post('/api/v1/messages/conversations').send({ type: 'DIRECT', participantIds: [teacher.id], message: 'Two' });
    expect(again.body.id).toBe(first.body.id);

    expect((await teacher.get('/api/v1/messages/unread-count')).body.unread).toBe(2);
    expect((await admin.get('/api/v1/messages/unread-count')).body.unread).toBe(0);

    await teacher.post(`/api/v1/messages/conversations/${first.body.id}/read`);
    expect((await teacher.get('/api/v1/messages/unread-count')).body.unread).toBe(0);

    const outsider = await makeUser('TEACHER');
    expect((await outsider.get(`/api/v1/messages/conversations/${first.body.id}/messages`)).status).toBe(404);
  });

  it('only lets course teachers post in the course conversation', async () => {
    const admin = await makeUser('ADMIN');
    const teacher = await makeUser('TEACHER');
    const student = await makeUser('STUDENT');
    const course = await admin.post('/api/v1/admin/courses').send({
      code: 'ANN',
      name: 'Announcements',
      startDate: '2026-01-05',
      endDate: '2026-12-18',
      teacherIds: [teacher.id],
    });
    await admin.post(`/api/v1/admin/courses/${course.body.id}/enrolments`).send({ studentId: student.id });
    const convs = await student.get('/api/v1/messages/conversations');
    const courseConv = convs.body.find((c: { type: string }) => c.type === 'COURSE');
    expect(courseConv).toBeDefined();

    const url = `/api/v1/messages/conversations/${courseConv.id}/messages`;
    expect((await student.post(url).send({ body: 'Can I post?' })).status).toBe(403);
    expect((await teacher.post(url).send({ body: 'Homework is online' })).status).toBe(201);
  });
});

describe('real-time delivery', () => {
  let server: http.Server;
  let url: string;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    server = http.createServer(app);
    attachSocketServer(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await closeSocketServer();
    await new Promise((resolve) => server.close(resolve));
  });

  it('pushes new messages to the recipient over Socket.IO', async () => {
    const admin = await makeUser('ADMIN');
    const teacher = await makeUser('TEACHER');
    const socket = connect(url, { auth: { token: teacher.token }, transports: ['websocket'] });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', reject);
    });

    const received = new Promise<{ conversationId: string; message: { body: string } }>((resolve) =>
      socket.on(SOCKET_EVENTS.messageNew, resolve),
    );
    await admin.post('/api/v1/messages/conversations').send({ type: 'DIRECT', participantIds: [teacher.id], message: 'Live!' });
    const event = await received;
    expect(event.message.body).toBe('Live!');
  });

  it('rejects sockets without a valid token', async () => {
    const socket = connect(url, { auth: { token: 'bad' }, transports: ['websocket'] });
    sockets.push(socket);
    const error = await new Promise<Error>((resolve) => socket.on('connect_error', resolve));
    expect(error.message).toBe('unauthorized');
  });
});
