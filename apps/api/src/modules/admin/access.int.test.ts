import { describe, expect, it } from 'vitest';
import { makeUser } from '../../test/factories';

describe('portal access and staff permissions', () => {
  it('keeps each role inside its own portal', async () => {
    const teacher = await makeUser('TEACHER');
    const student = await makeUser('STUDENT');
    const admin = await makeUser('ADMIN');

    expect((await teacher.get('/api/v1/admin/dashboard')).status).toBe(403);
    expect((await student.get('/api/v1/admin/dashboard')).status).toBe(403);
    expect((await student.get('/api/v1/teacher/dashboard')).status).toBe(403);
    expect((await teacher.get('/api/v1/student/dashboard')).status).toBe(403);
    expect((await admin.get('/api/v1/teacher/dashboard')).status).toBe(403);

    expect((await admin.get('/api/v1/admin/dashboard')).status).toBe(200);
    expect((await teacher.get('/api/v1/teacher/dashboard')).status).toBe(200);
    expect((await student.get('/api/v1/student/dashboard')).status).toBe(200);
  });

  it('gates each admin area behind its permission', async () => {
    const office = await makeUser('STAFF', { permissions: ['STUDENTS'] });
    expect((await office.get('/api/v1/admin/students')).status).toBe(200);
    expect((await office.get('/api/v1/admin/finance/invoices')).status).toBe(403);
    expect((await office.get('/api/v1/admin/accommodation')).status).toBe(403);
    expect((await office.put('/api/v1/admin/school').send({ legalName: 'X' })).status).toBe(403);
    // reading school details and lookups is open to every office user
    expect((await office.get('/api/v1/admin/school')).status).toBe(200);
    expect((await office.get('/api/v1/admin/lookup/employees')).status).toBe(200);
  });

  it('lets staff with STUDENTS create a student with a generated number', async () => {
    const office = await makeUser('STAFF', { permissions: ['STUDENTS'] });
    const res = await office.post('/api/v1/admin/students').send({
      firstName: 'Ana',
      lastName: 'Silva',
      email: 'ana.silva@test.local',
      password: 'Password1',
      cefrLevel: 'B1',
    });
    expect(res.status).toBe(201);
    expect(res.body.studentProfile.studentNumber).toMatch(/^STU-\d{4}$/);
    expect(res.body.passwordHash).toBeUndefined();

    const dup = await office.post('/api/v1/admin/students').send({
      firstName: 'Ana',
      lastName: 'Other',
      email: 'ANA.SILVA@test.local',
      password: 'Password1',
    });
    expect(dup.status).toBe(409);
  });

  it('validates input and reports field errors', async () => {
    const office = await makeUser('STAFF', { permissions: ['STUDENTS'] });
    const res = await office.post('/api/v1/admin/students').send({ firstName: '', email: 'bad' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details.fields)).toEqual(expect.arrayContaining(['firstName', 'email', 'password']));
  });

  it("doesn't let staff create admins or grant permissions", async () => {
    const hr = await makeUser('STAFF', { permissions: ['EMPLOYEES'] });
    const base = { firstName: 'N', lastName: 'M', password: 'Password1' };
    expect((await hr.post('/api/v1/admin/employees').send({ ...base, email: 'a@x.test', role: 'ADMIN' })).status).toBe(403);
    expect(
      (await hr.post('/api/v1/admin/employees').send({ ...base, email: 'b@x.test', role: 'STAFF', permissions: ['FINANCE'] })).status,
    ).toBe(403);
    const teacher = await hr.post('/api/v1/admin/employees').send({ ...base, email: 'c@x.test', role: 'TEACHER' });
    expect(teacher.status).toBe(201);
    expect(teacher.body.employeeProfile.staffNumber).toMatch(/^STF-\d{4}$/);
  });

  it('deactivates rather than deletes students', async () => {
    const office = await makeUser('STAFF', { permissions: ['STUDENTS'] });
    const student = await makeUser('STUDENT');
    expect((await office.del(`/api/v1/admin/students/${student.id}`)).status).toBe(204);
    const list = await office.get('/api/v1/admin/students');
    expect(list.body.items.map((s: { id: string }) => s.id)).not.toContain(student.id);
    const inactive = await office.get('/api/v1/admin/students?active=false');
    expect(inactive.body.items.map((s: { id: string }) => s.id)).toContain(student.id);
  });
});
