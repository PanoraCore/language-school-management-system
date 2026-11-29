import { describe, expect, it } from 'vitest';
import { addDays, todayIso } from '../../lib/dates';
import { enrol, makeCourse, makeLesson, makeUser } from '../../test/factories';

async function classroom() {
  const teacher = await makeUser('TEACHER');
  const student = await makeUser('STUDENT');
  const outsider = await makeUser('STUDENT');
  const course = await makeCourse([teacher.id]);
  await enrol(course.id, student.id);
  return { teacher, student, outsider, course };
}

describe('teacher portal scoping', () => {
  it("blocks teachers from courses they don't teach", async () => {
    const { course } = await classroom();
    const otherTeacher = await makeUser('TEACHER');
    expect((await otherTeacher.get(`/api/v1/teacher/courses/${course.id}`)).status).toBe(403);
    expect((await otherTeacher.get(`/api/v1/teacher/courses/${course.id}/gradebook`)).status).toBe(403);
    expect((await otherTeacher.post(`/api/v1/teacher/courses/${course.id}/assessments`).send({})).status).toBe(403);
  });

  it('lists only my courses', async () => {
    const { teacher, course } = await classroom();
    await makeCourse([(await makeUser('TEACHER')).id]);
    const res = await teacher.get('/api/v1/teacher/courses');
    expect(res.body.map((c: { id: string }) => c.id)).toEqual([course.id]);
  });
});

describe('attendance', () => {
  it('marks a register, upserts on re-save, and completes the lesson', async () => {
    const { teacher, student, outsider, course } = await classroom();
    const lesson = await makeLesson(course.id, addDays(todayIso(), -1), teacher.id);
    const url = `/api/v1/teacher/lessons/${lesson.id}/attendance`;

    const bad = await teacher.put(url).send({ records: [{ studentId: outsider.id, status: 'PRESENT' }] });
    expect(bad.status).toBe(400);

    const first = await teacher.put(url).send({ records: [{ studentId: student.id, status: 'LATE', minutesLate: 10 }] });
    expect(first.status).toBe(200);
    expect(first.body.lesson.status).toBe('COMPLETED');
    expect(first.body.rows[0].attendance).toMatchObject({ status: 'LATE', minutesLate: 10 });

    const second = await teacher.put(url).send({ records: [{ studentId: student.id, status: 'PRESENT' }] });
    expect(second.body.rows[0].attendance).toMatchObject({ status: 'PRESENT', minutesLate: null });

    const mine = await student.get('/api/v1/student/attendance');
    expect(mine.body.overall.rate).toBe(100);
  });

  it('refuses registers for future lessons', async () => {
    const { teacher, student, course } = await classroom();
    const lesson = await makeLesson(course.id, addDays(todayIso(), 3), teacher.id);
    const res = await teacher.put(`/api/v1/teacher/lessons/${lesson.id}/attendance`).send({
      records: [{ studentId: student.id, status: 'PRESENT' }],
    });
    expect(res.status).toBe(409);
  });
});

describe('grades', () => {
  it('hides grades from students until results are published', async () => {
    const { teacher, student, course } = await classroom();
    const assessment = await teacher.post(`/api/v1/teacher/courses/${course.id}/assessments`).send({
      title: 'Midterm',
      type: 'MIDTERM',
      date: todayIso(),
      maxScore: 50,
      weight: 40,
    });
    expect(assessment.status).toBe(201);

    const over = await teacher.put(`/api/v1/teacher/assessments/${assessment.body.id}/grades`).send({
      grades: [{ studentId: student.id, score: 51 }],
    });
    expect(over.status).toBe(400);

    const saved = await teacher.put(`/api/v1/teacher/assessments/${assessment.body.id}/grades`).send({
      grades: [{ studentId: student.id, score: 40, cefrLevel: 'B2', comment: 'Well done' }],
    });
    expect(saved.body.students[0].average).toBe(80);

    let mine = await student.get('/api/v1/student/grades');
    expect(mine.body[0].assessments).toHaveLength(0);

    await teacher.patch(`/api/v1/teacher/assessments/${assessment.body.id}`).send({ resultsPublished: true });
    mine = await student.get('/api/v1/student/grades');
    expect(mine.body[0].assessments[0].grade).toMatchObject({ score: 40, comment: 'Well done' });
    expect(mine.body[0].average).toBe(80);
  });
});

describe('homework', () => {
  it('runs the full cycle: set, submit (late), resubmit, mark, locked', async () => {
    const { teacher, student, outsider, course } = await classroom();
    const due = new Date(Date.now() - 60_000).toISOString(); // already past
    const created = await teacher
      .post(`/api/v1/teacher/courses/${course.id}/assignments`)
      .field('title', 'Essay')
      .field('instructions', 'Write 200 words')
      .field('dueAt', due)
      .field('maxScore', '20')
      .field('allowLate', 'true')
      .attach('files', Buffer.from('brief'), { filename: 'brief.txt', contentType: 'text/plain' });
    expect(created.status).toBe(201);
    expect(created.body.files).toHaveLength(1);

    const list = await student.get('/api/v1/student/assignments');
    expect(list.body).toHaveLength(1);
    expect((await outsider.get(`/api/v1/student/assignments/${created.body.id}`)).status).toBe(403);

    const submit = await student.post(`/api/v1/student/assignments/${created.body.id}/submission`).field('text', 'My essay');
    expect(submit.status).toBe(201);
    expect(submit.body.isLate).toBe(true);

    const resubmit = await student
      .post(`/api/v1/student/assignments/${created.body.id}/submission`)
      .field('text', 'My better essay');
    expect(resubmit.status).toBe(201);
    expect(resubmit.body.text).toBe('My better essay');

    const view = await teacher.get(`/api/v1/teacher/assignments/${created.body.id}`);
    expect(view.body.submissions).toHaveLength(1);
    expect(view.body.notSubmitted).toHaveLength(0);

    const tooHigh = await teacher.patch(`/api/v1/teacher/submissions/${resubmit.body.id}`).send({ score: 25 });
    expect(tooHigh.status).toBe(409);
    const marked = await teacher.patch(`/api/v1/teacher/submissions/${resubmit.body.id}`).send({ score: 18, feedback: 'Great' });
    expect(marked.body.status).toBe('RETURNED');

    const locked = await student.post(`/api/v1/student/assignments/${created.body.id}/submission`).field('text', 'again');
    expect(locked.status).toBe(409);
  });

  it('refuses late work when the homework does not allow it', async () => {
    const { teacher, student, course } = await classroom();
    const created = await teacher.post(`/api/v1/teacher/courses/${course.id}/assignments`).send({
      title: 'Strict',
      instructions: 'On time only',
      dueAt: new Date(Date.now() - 60_000).toISOString(),
      allowLate: false,
    });
    const res = await student.post(`/api/v1/student/assignments/${created.body.id}/submission`).send({ text: 'late' });
    expect(res.status).toBe(409);
  });

  it('keeps draft homework hidden from students', async () => {
    const { teacher, student, course } = await classroom();
    const draft = await teacher.post(`/api/v1/teacher/courses/${course.id}/assignments`).send({
      title: 'Draft',
      instructions: 'Not yet',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      publish: false,
    });
    expect(draft.body.publishedAt).toBeNull();
    expect((await student.get('/api/v1/student/assignments')).body).toHaveLength(0);
    expect((await student.get(`/api/v1/student/assignments/${draft.body.id}`)).status).toBe(404);
  });
});

describe('learning resources and files', () => {
  it('only lets enrolled students download course files', async () => {
    const { teacher, student, outsider, course } = await classroom();
    const upload = await teacher
      .post(`/api/v1/teacher/courses/${course.id}/resources`)
      .field('title', 'Unit 1 slides')
      .attach('file', Buffer.from('%PDF-1.4 test'), { filename: 'unit1.pdf', contentType: 'application/pdf' });
    expect(upload.status).toBe(201);
    const fileId = upload.body.file.id;

    const link = await student.get(`/api/v1/files/${fileId}/link`);
    expect(link.status).toBe(200);
    const download = await student.get(link.body.url);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('application/pdf');

    expect((await outsider.get(`/api/v1/files/${fileId}/link`)).status).toBe(403);
    expect((await outsider.get(`/api/v1/student/courses/${course.id}/resources`)).status).toBe(403);
  });

  it('rejects disallowed file types', async () => {
    const { teacher, course } = await classroom();
    const res = await teacher
      .post(`/api/v1/teacher/courses/${course.id}/resources`)
      .field('title', 'Script')
      .attach('file', Buffer.from('MZ'), { filename: 'virus.exe', contentType: 'application/x-msdownload' });
    expect(res.status).toBe(400);
  });

  it('rejects tampered signed links', async () => {
    const { teacher, course } = await classroom();
    const upload = await teacher
      .post(`/api/v1/teacher/courses/${course.id}/resources`)
      .field('title', 'Notes')
      .attach('file', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' });
    const link = await teacher.get(`/api/v1/files/${upload.body.file.id}/link`);
    const tampered = link.body.url.replace(/sig=[^&]+/, 'sig=forged');
    expect((await teacher.get(tampered)).status).toBe(403);
  });
});
