// Seeds a realistic dataset relative to today. Wipes all data first — never run against production.
// Every account's password is: Password123!
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import type { AttendanceStatus, Permission } from '@lsms/shared';
import { nextReference } from '../src/lib/counters';
import { addDays, isoDay, isoWeekday, toDate, todayIso } from '../src/lib/dates';
import { prisma } from '../src/lib/prisma';
import { createCourse, enrolStudent } from '../src/modules/courses/service';
import { createInvoice, createPayment } from '../src/modules/finance/service';
import { createConversation, sendMessage } from '../src/modules/messaging/service';
import { createHoliday, createSlot } from '../src/modules/timetable/service';
import type { AuthClaims } from '../src/lib/tokens';

if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');

// Deterministic pseudo-random numbers so every seed produces the same data.
let state = 20260930;
const rand = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const shuffle = <T>(arr: T[]) => [...arr].sort(() => rand() - 0.5);

const today = todayIso();
const PASSWORD = 'Password123!';

async function wipe() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  if (list) await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

async function main() {
  console.log('Wiping database…');
  await wipe();
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // ── School & rooms ──────────────────────────────────────────────────────────
  await prisma.school.create({
    data: {
      id: 1,
      legalName: 'Riverside Language School Ltd',
      tradingName: 'Riverside Language School',
      email: 'office@riverside.test',
      phone: '020 7946 0000',
      website: 'https://riverside.test',
      street: '12 Riverside Walk',
      city: 'London',
      postcode: 'SE1 9XX',
      companiesHouseNo: '09876543',
      vatRegistered: true,
      vatNumber: 'GB123456789',
      bankName: 'Example Bank',
      bankAccountName: 'Riverside Language School Ltd',
      bankAccountNumber: '12345678',
      bankSortCode: '12-34-56',
      invoicePrefix: 'RLS-',
    },
  });
  const rooms = await Promise.all(
    ['Room 1', 'Room 2', 'Room 3', 'Room 4', 'Computer Lab', 'Meeting Room'].map((name, i) =>
      prisma.room.create({
        data: { name, capacity: i === 5 ? 8 : 14, type: i === 4 ? 'LAB' : i === 5 ? 'MEETING_ROOM' : 'CLASSROOM' },
      }),
    ),
  );

  // ── People ──────────────────────────────────────────────────────────────────
  async function employee(
    firstName: string,
    lastName: string,
    email: string,
    role: 'ADMIN' | 'STAFF' | 'TEACHER',
    extra: { jobTitle?: string; department?: string; specialization?: string; permissions?: Permission[] } = {},
  ) {
    return prisma.user.create({
      data: {
        firstName,
        lastName,
        email,
        role,
        passwordHash,
        phone: `07700 9${String(Math.floor(rand() * 100000)).padStart(5, '0')}`,
        employeeProfile: {
          create: {
            staffNumber: await nextReference(prisma, 'staff'),
            startDate: toDate(addDays(today, -Math.floor(rand() * 1500) - 60)),
            permissions: extra.permissions ?? [],
            jobTitle: extra.jobTitle,
            department: extra.department,
            specialization: extra.specialization,
          },
        },
      },
    });
  }

  const admin = await employee('Alex', 'Morgan', 'admin@school.test', 'ADMIN', { jobTitle: 'Director of Studies', department: 'Management' });
  const office = await employee('Priya', 'Shah', 'office@school.test', 'STAFF', {
    jobTitle: 'Student Services Manager',
    department: 'Office',
    permissions: ['STUDENTS', 'COURSES', 'TIMETABLE', 'ACCOMMODATION', 'MEETINGS_TASKS', 'EMPLOYEES'],
  });
  const finance = await employee('Tom', 'Okafor', 'finance@school.test', 'STAFF', {
    jobTitle: 'Finance Officer',
    department: 'Finance',
    permissions: ['FINANCE', 'STUDENTS'],
  });

  const teacherData = [
    ['Sarah', 'Johnson', 'General English'],
    ['Michael', 'Brown', 'Business English'],
    ['Emily', 'Davis', 'IELTS Preparation'],
    ['James', 'Wilson', 'Cambridge Exams'],
    ['Laura', 'Martinez', 'Conversation Skills'],
    ['Robert', 'Anderson', 'Academic Writing'],
    ['Jessica', 'Taylor', 'Grammar & Vocabulary'],
    ['David', 'Thomas', 'Pronunciation'],
  ] as const;
  const teachers: Awaited<ReturnType<typeof employee>>[] = [];
  for (const [first, last, spec] of teacherData) {
    teachers.push(
      await employee(first, last, `${first.toLowerCase()}.${last.toLowerCase()}@school.test`, 'TEACHER', {
        jobTitle: 'EFL Teacher',
        department: 'Teaching',
        specialization: spec,
      }),
    );
  }

  const firstNames = ['Ana', 'Luca', 'Yuki', 'Mateo', 'Fatima', 'Jonas', 'Mei', 'Omar', 'Sofia', 'Kenji', 'Elif', 'Pedro', 'Chloé', 'Arjun', 'Nadia', 'Hugo', 'Min-jun', 'Lea', 'Karim', 'Isabela'];
  const lastNames = ['Silva', 'Rossi', 'Tanaka', 'García', 'Haddad', 'Müller', 'Chen', 'Aziz', 'Novak', 'Sato', 'Yılmaz', 'Costa', 'Dubois', 'Patel', 'Kowalski', 'Lefèvre', 'Kim', 'Schmidt', 'Benali', 'Souza'];
  const nationalities = ['Brazilian', 'Italian', 'Japanese', 'Spanish', 'Saudi', 'German', 'Chinese', 'Egyptian', 'Czech', 'Turkish', 'French', 'Indian', 'Polish', 'Korean', 'Colombian'];
  const levels = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;
  const students = [];
  for (let i = 0; i < 40; i++) {
    const firstName = firstNames[i % firstNames.length];
    const lastName = lastNames[(i * 7) % lastNames.length];
    const n = await nextReference(prisma, 'student');
    students.push(
      await prisma.user.create({
        data: {
          firstName,
          lastName,
          email: `student${i + 1}@school.test`,
          role: 'STUDENT',
          passwordHash,
          phone: `07800 1${String(10000 + i).padStart(5, '0')}`,
          studentProfile: {
            create: {
              studentNumber: n,
              dateOfBirth: toDate(`${1990 + Math.floor(rand() * 15)}-0${1 + Math.floor(rand() * 9)}-1${Math.floor(rand() * 9)}`),
              nationality: pick(nationalities),
              firstLanguage: 'Other',
              cefrLevel: pick(levels),
              city: 'London',
              country: 'United Kingdom',
              emergencyName: `${pick(firstNames)} ${lastName}`,
              emergencyRelationship: pick(['Parent', 'Partner', 'Sibling']),
              emergencyPhone: '+44 20 7946 0999',
              photoConsent: rand() > 0.3,
              mediaConsent: rand() > 0.5,
              dataProcessingConsent: true,
              ...(i % 9 === 0 && { allergies: 'Peanuts' }),
            },
          },
        },
      }),
    );
  }
  console.log(`Created ${teachers.length} teachers, ${students.length} students, 3 office users`);

  const adminClaims: AuthClaims = { sub: admin.id, role: 'ADMIN', permissions: [] };

  // ── Courses, slots, lessons, enrolments ─────────────────────────────────────
  const courseDefs = [
    { code: 'GE-A2', name: 'General English Elementary', level: 'A2', t: [0, 6], slots: [[1, '09:00', '11:00'], [3, '09:00', '11:00'], [5, '09:00', '11:00']], start: -42, weeks: 12, price: 1200 },
    { code: 'GE-B1', name: 'General English Intermediate', level: 'B1', t: [0], slots: [[2, '09:00', '11:30'], [4, '09:00', '11:30']], start: -42, weeks: 12, price: 1100 },
    { code: 'BE-B2', name: 'Business English', level: 'B2', t: [1], slots: [[1, '14:00', '16:00'], [3, '14:00', '16:00']], start: -35, weeks: 10, price: 1400 },
    { code: 'IELTS-B2', name: 'IELTS Preparation', level: 'B2', t: [2, 5], slots: [[1, '11:30', '13:30'], [2, '11:30', '13:30'], [4, '11:30', '13:30']], start: -28, weeks: 10, price: 1600 },
    { code: 'FCE-B2', name: 'Cambridge B2 First', level: 'B2', t: [3], slots: [[2, '14:00', '16:30'], [5, '14:00', '16:30']], start: -21, weeks: 12, price: 1500 },
    { code: 'CONV-B1', name: 'Conversation Club', level: 'B1', t: [4], slots: [[3, '16:30', '18:00']], start: -56, weeks: 20, price: 450 },
    { code: 'AW-C1', name: 'Academic Writing', level: 'C1', t: [5], slots: [[4, '14:00', '16:00']], start: -14, weeks: 8, price: 900 },
    { code: 'PRON-A2', name: 'Pronunciation Workshop', level: 'A2', t: [7], slots: [[5, '11:30', '13:00']], start: -70, weeks: 8, price: 400 },
    { code: 'GE-A1', name: 'General English Beginner', level: 'A1', t: [6], slots: [[1, '09:00', '11:00'], [3, '09:00', '11:00']], start: 14, weeks: 10, price: 1000 },
    { code: 'CAE-C1', name: 'Cambridge C1 Advanced', level: 'C1', t: [3, 2], slots: [[1, '16:30', '18:30'], [4, '16:30', '18:30']], start: 28, weeks: 12, price: 1700 },
  ] as const;

  const startMonday = (offset: number) => {
    const d = addDays(today, offset);
    return addDays(d, 1 - isoWeekday(d));
  };

  const courses = [];
  for (const [ci, def] of courseDefs.entries()) {
    const startDate = startMonday(def.start);
    const endDate = addDays(startDate, def.weeks * 7 - 3); // ends on a Friday
    const status = endDate < today ? 'COMPLETED' : 'ACTIVE';
    const course = await createCourse(
      {
        code: def.code,
        name: def.name,
        level: def.level,
        startDate,
        endDate,
        price: def.price,
        maxStudents: 12,
        status,
        description: `${def.name} (${def.level}). Small-group course with a focus on practical communication.`,
        teacherIds: def.t.map((i) => teachers[i].id),
        leadTeacherId: teachers[def.t[0]].id,
      },
      admin.id,
    );
    for (const [si, [day, start, end]] of def.slots.entries()) {
      await createSlot(course.id, {
        dayOfWeek: day,
        startTime: start,
        endTime: end,
        roomId: rooms[(ci + si) % 5].id,
        teacherId: teachers[def.t[si % def.t.length]].id,
      });
    }
    courses.push({ ...course, def });
  }

  // a school-wide closure in the recent past, and one coming up
  await createHoliday({ title: 'Bank holiday', startDate: startMonday(-14), endDate: startMonday(-14) });
  await createHoliday({ title: 'Half-term closure', startDate: addDays(startMonday(21), 0), endDate: addDays(startMonday(21), 4) });

  const enrolled = new Map<string, string[]>(); // courseId -> studentIds
  const pool = shuffle(students.map((s) => s.id));
  for (const [ci, course] of courses.entries()) {
    const size = 6 + Math.floor(rand() * 5);
    const ids = Array.from({ length: size }, (_, k) => pool[(ci * 5 + k) % pool.length]);
    const unique = [...new Set(ids)];
    for (const id of unique) await enrolStudent(course.id, id, admin.id);
    enrolled.set(course.id, unique);
  }
  console.log(`Created ${courses.length} courses with lessons and enrolments`);

  // ── Attendance for past lessons ─────────────────────────────────────────────
  const pastLessons = await prisma.lesson.findMany({
    where: { date: { lt: toDate(today) }, status: 'SCHEDULED' },
    select: { id: true, courseId: true, teacherId: true, course: { select: { teachers: { select: { teacherId: true } } } } },
  });
  const statuses: AttendanceStatus[] = ['PRESENT', 'PRESENT', 'PRESENT', 'PRESENT', 'PRESENT', 'PRESENT', 'LATE', 'ABSENT', 'EXCUSED'];
  let marked = 0;
  for (const lesson of pastLessons) {
    if (rand() < 0.08) continue; // a few registers were never taken
    const marker = lesson.teacherId ?? lesson.course.teachers[0].teacherId;
    const data = (enrolled.get(lesson.courseId) ?? []).map((studentId) => {
      const status = pick(statuses);
      return { lessonId: lesson.id, studentId, status, minutesLate: status === 'LATE' ? 5 + Math.floor(rand() * 20) : null, markedById: marker };
    });
    await prisma.attendance.createMany({ data });
    await prisma.lesson.update({ where: { id: lesson.id }, data: { status: 'COMPLETED', topic: pick(['Past simple', 'Phrasal verbs', 'Speaking practice', 'Reading skills', 'Listening skills', 'Essay structure', 'Modal verbs']) } });
    marked += data.length;
  }
  console.log(`Marked ${marked} attendance records`);

  // ── Assessments, grades, homework, resources ────────────────────────────────
  for (const course of courses) {
    const studentIds = enrolled.get(course.id) ?? [];
    const teacherId = teachers[course.def.t[0]].id;
    const start = isoDay(new Date(course.startDate));
    const end = isoDay(new Date(course.endDate));

    const assessmentDefs = [
      { title: 'Progress test 1', type: 'TEST', offset: 21, weight: 20 },
      { title: 'Mid-course exam', type: 'MIDTERM', offset: Math.floor(course.def.weeks * 3.5), weight: 30 },
      { title: 'Final exam', type: 'FINAL_EXAM', offset: course.def.weeks * 7 - 4, weight: 50 },
    ] as const;
    for (const a of assessmentDefs) {
      const date = addDays(start, a.offset);
      if (date > end) continue;
      const past = date < today;
      const assessment = await prisma.assessment.create({
        data: {
          courseId: course.id,
          title: a.title,
          type: a.type,
          date: toDate(date),
          maxScore: 100,
          weight: a.weight,
          resultsPublished: past,
          createdById: teacherId,
        },
      });
      if (past) {
        await prisma.grade.createMany({
          data: studentIds.map((studentId) => ({
            assessmentId: assessment.id,
            studentId,
            score: 45 + Math.floor(rand() * 55),
            comment: pick(['Good progress', 'Keep practising your writing', 'Excellent work', 'Review the unit vocabulary', null]),
            gradedById: teacherId,
          })),
        });
      }
    }

    for (const [k, offsetFromToday] of [-10, 5].entries()) {
      const due = addDays(today, offsetFromToday);
      if (due < start || due > end) continue;
      const assignment = await prisma.assignment.create({
        data: {
          courseId: course.id,
          title: k === 0 ? 'Write a short email' : 'Reading worksheet: Unit 5',
          instructions:
            k === 0
              ? 'Write an email (150–180 words) to a friend describing your first week in London.'
              : 'Complete exercises 1–4 on page 52 and submit your answers.',
          dueAt: new Date(`${due}T17:00:00.000Z`),
          maxScore: 20,
          allowLate: true,
          publishedAt: new Date(`${addDays(due, -7)}T09:00:00.000Z`),
          createdById: teacherId,
        },
      });
      for (const studentId of studentIds) {
        if (rand() < (k === 0 ? 0.8 : 0.3)) {
          const submittedAt = new Date(`${addDays(due, rand() < 0.15 ? 1 : -1)}T12:00:00.000Z`);
          const graded = k === 0 && rand() < 0.6;
          await prisma.submission.create({
            data: {
              assignmentId: assignment.id,
              studentId,
              text: 'Dear Sam, my first week in London has been amazing…',
              submittedAt,
              isLate: submittedAt > assignment.dueAt,
              ...(graded && { status: 'RETURNED', score: 10 + Math.floor(rand() * 11), feedback: 'Nice structure. Watch your past tense forms.', gradedById: teacherId, gradedAt: new Date() }),
            },
          });
        }
      }
    }

    await prisma.resource.createMany({
      data: [
        { courseId: course.id, title: 'Course handbook', type: 'LINK', url: 'https://example.org/handbook', uploadedById: teacherId },
        { courseId: course.id, title: 'BBC Learning English', type: 'LINK', url: 'https://www.bbc.co.uk/learningenglish', description: 'Extra listening practice', uploadedById: teacherId },
      ],
    });
  }
  console.log('Created assessments, grades, homework and resources');

  // ── Staff operations ────────────────────────────────────────────────────────
  const meetingDefs = [
    { title: 'Weekly academic meeting', day: 1, time: '12:00', attendees: teachers.slice(0, 5) },
    { title: 'IELTS course review', day: 2, time: '16:00', attendees: [teachers[2], teachers[5]] },
    { title: 'Student welfare check-in', day: 3, time: '13:00', attendees: [office, teachers[0]] },
  ];
  for (const m of meetingDefs) {
    const date = addDays(today, m.day);
    await prisma.meeting.create({
      data: {
        title: m.title,
        startAt: new Date(`${date}T${m.time}:00.000Z`),
        endAt: new Date(new Date(`${date}T${m.time}:00.000Z`).getTime() + 3_600_000),
        roomId: rooms[5].id,
        organizerId: admin.id,
        attendees: {
          create: [{ userId: admin.id, response: 'ACCEPTED' }, ...m.attendees.map((u) => ({ userId: u.id, response: pick(['PENDING', 'ACCEPTED'] as const) }))],
        },
      },
    });
  }

  const taskDefs = [
    ['Chase unpaid invoices', finance, 'HIGH', 'IN_PROGRESS', 3, 'Finance'],
    ['Prepare end-of-course certificates', office, 'MEDIUM', 'TODO', 10, 'Admin'],
    ['Update IELTS mock exam papers', teachers[2], 'MEDIUM', 'TODO', 7, 'Teaching'],
    ['Order new whiteboard markers', office, 'LOW', 'BACKLOG', null, 'Supplies'],
    ['Write placement test for new A1 group', teachers[6], 'HIGH', 'TODO', 5, 'Teaching'],
    ['Renew accommodation insurance', admin, 'MEDIUM', 'DONE', -2, 'Accommodation'],
    ['Review student feedback survey', teachers[0], 'LOW', 'IN_PROGRESS', 14, 'Teaching'],
    ['Plan social programme for next month', office, 'MEDIUM', 'TODO', 12, 'Students'],
  ] as const;
  for (const [title, assignee, priority, status, due, category] of taskDefs) {
    await prisma.task.create({
      data: {
        title,
        assigneeId: assignee.id,
        createdById: admin.id,
        priority,
        status,
        category,
        dueDate: due === null ? null : toDate(addDays(today, due)),
        completedAt: status === 'DONE' ? new Date() : null,
      },
    });
  }

  await prisma.leaveRequest.createMany({
    data: [
      { employeeId: teachers[3].id, type: 'ANNUAL', startDate: toDate(addDays(today, 8)), endDate: toDate(addDays(today, 12)), status: 'APPROVED', reviewedById: admin.id, reviewedAt: new Date() },
      { employeeId: teachers[7].id, type: 'SICK', startDate: toDate(addDays(today, -1)), endDate: toDate(addDays(today, 1)), status: 'APPROVED', reviewedById: office.id, reviewedAt: new Date() },
      { employeeId: office.id, type: 'ANNUAL', startDate: toDate(addDays(today, 20)), endDate: toDate(addDays(today, 24)), status: 'PENDING' },
      { employeeId: teachers[1].id, type: 'OTHER', startDate: toDate(addDays(today, 15)), endDate: toDate(addDays(today, 15)), status: 'PENDING', reason: 'Conference' },
    ],
  });

  await prisma.calendarEvent.createMany({
    data: [
      { title: 'Welcome party for new students', startAt: new Date(`${addDays(today, 4)}T17:00:00.000Z`), endAt: new Date(`${addDays(today, 4)}T19:00:00.000Z`), location: 'Common room', type: 'EVENT', audience: 'ALL', color: '#2E7D32', createdById: office.id },
      { title: 'Staff training day', startAt: new Date(`${addDays(today, 9)}T09:00:00.000Z`), allDay: true, type: 'EVENT', audience: 'EMPLOYEES', color: '#F57F17', createdById: admin.id },
      { title: 'IELTS official test date', startAt: new Date(`${addDays(today, 25)}T09:00:00.000Z`), allDay: true, type: 'EXAM', audience: 'COURSE', courseId: courses[3].id, color: '#C62828', createdById: admin.id },
      { title: 'Museum trip', startAt: new Date(`${addDays(today, 11)}T14:00:00.000Z`), endAt: new Date(`${addDays(today, 11)}T17:00:00.000Z`), location: 'British Museum', type: 'EVENT', audience: 'STUDENTS', createdById: office.id },
      { title: 'Timetable change deadline', startAt: new Date(`${addDays(today, 6)}T12:00:00.000Z`), type: 'DEADLINE', audience: 'EMPLOYEES', createdById: admin.id },
    ],
  });

  // ── Accommodation ───────────────────────────────────────────────────────────
  const accDefs = [
    ['Riverside Homestay – Green family', 'Homestay', 2, 220, 'Southwark'],
    ['Kings Cross Student Residence', 'En-suite room', 6, 290, 'Kings Cross'],
    ['Camden Shared Flat', 'Shared flat', 3, 240, 'Camden'],
    ['Homestay – Patel family', 'Homestay', 1, 210, 'Croydon'],
    ['Stratford Studios', 'Studio', 4, 330, 'Stratford'],
  ] as const;
  const placementPool = shuffle(students.map((s) => s.id)).slice(0, 12);
  let p = 0;
  for (const [propertyName, roomType, capacity, price, area] of accDefs) {
    const acc = await prisma.accommodation.create({
      data: {
        propertyName,
        roomType,
        capacity,
        pricePerWeek: price,
        city: 'London',
        street: `${10 + Math.floor(rand() * 80)} ${area} Road`,
        country: 'United Kingdom',
        amenities: 'Wi-Fi, bedding, kitchen access',
        landlordName: `${pick(firstNames)} ${pick(lastNames)}`,
        landlordPhone: '020 7946 0123',
        availableFrom: toDate(addDays(today, -60)),
      },
    });
    for (let k = 0; k < Math.min(capacity, 3) && p < placementPool.length; k++, p++) {
      await prisma.placement.create({
        data: {
          accommodationId: acc.id,
          studentId: placementPool[p],
          startDate: toDate(addDays(today, -30 + k * 7)),
          endDate: toDate(addDays(today, 40 + k * 7)),
          status: 'ACTIVE',
        },
      });
    }
  }

  // ── Finance ─────────────────────────────────────────────────────────────────
  let invoices = 0;
  for (const course of courses.slice(0, 8)) {
    for (const studentId of enrolled.get(course.id) ?? []) {
      const issueDate = addDays(isoDay(new Date(course.startDate)), -14);
      const invoice = await createInvoice({
        studentId,
        issueDate,
        dueDate: addDays(issueDate, 30),
        lines: [
          { description: `${course.name} tuition`, courseId: course.id, quantity: 1, unitPrice: course.def.price, vatRate: 0 },
          { description: 'Registration fee', quantity: 1, unitPrice: 75, vatRate: 20 },
        ],
        issue: true,
      });
      invoices++;
      const r = rand();
      if (r < 0.65) {
        await createPayment({ invoiceId: invoice.id, amount: Number(invoice.total), date: addDays(issueDate, 7), method: pick(['BANK_TRANSFER', 'CARD'] as const), status: 'COMPLETED' });
      } else if (r < 0.85) {
        await createPayment({ invoiceId: invoice.id, amount: Math.round(Number(invoice.total) / 2), date: addDays(issueDate, 10), method: 'CARD', status: 'COMPLETED' });
      }
    }
  }
  for (const [source, category, amount, offset] of [
    ['British Council grant', 'GRANT', 5000, -40],
    ['Placement test fees', 'ADMIN_FEE', 450, -20],
    ['Textbook sales', 'OTHER', 320, -8],
  ] as const) {
    await prisma.income.create({
      data: { reference: await nextReference(prisma, 'income'), source, category, amount, date: toDate(addDays(today, offset)) },
    });
  }
  const expenses = [
    ['Riverside Properties', 'RENT', 6500, -30],
    ['Thames Energy', 'UTILITIES', 820, -25],
    ['Payroll', 'SALARIES', 28400, -28],
    ['Oxford University Press', 'SUPPLIES', 1240, -18],
    ['Social media ads', 'MARKETING', 600, -12],
    ['IT support contract', 'IT', 350, -9],
    ['Riverside Properties', 'RENT', 6500, 0],
  ] as const;
  for (const [supplier, category, amount, offset] of expenses) {
    await prisma.expense.create({
      data: { reference: await nextReference(prisma, 'expense'), supplier, category, amount, vatAmount: category === 'SUPPLIES' ? 0 : Math.round(amount / 6), date: toDate(addDays(today, offset)) },
    });
  }
  console.log(`Created ${invoices} invoices with payments, income and expenses`);

  // ── Messages ────────────────────────────────────────────────────────────────
  const student1 = enrolled.get(courses[0].id)![0];
  const studentClaims: AuthClaims = { sub: student1, role: 'STUDENT', permissions: [] };
  const teacherClaims: AuthClaims = { sub: teachers[0].id, role: 'TEACHER', permissions: [] };
  const dm = await createConversation(studentClaims, {
    type: 'DIRECT',
    participantIds: [teachers[0].id],
    message: 'Hi Sarah, could you send me the slides from Monday?',
  });
  await sendMessage(teacherClaims, dm.conversation.id, "Of course — I've uploaded them to the course resources.", []);
  await createConversation(adminClaims, {
    type: 'GROUP',
    title: 'Teaching team',
    participantIds: teachers.map((t) => t.id),
    message: 'Reminder: registers need to be completed by the end of each day. Thanks all!',
  });
  const courseConversation = await prisma.conversation.findUnique({ where: { courseId: courses[0].id } });
  if (courseConversation) {
    await sendMessage(teacherClaims, courseConversation.id, 'Welcome to the course! Please bring your notebook on Monday.', []);
  }

  console.log('\nSeed complete. Sign in with any of these (password: %s):', PASSWORD);
  console.log('  admin@school.test          ADMIN');
  console.log('  office@school.test         STAFF (students, courses, timetable, accommodation, meetings/tasks, staff)');
  console.log('  finance@school.test        STAFF (finance, students)');
  console.log('  sarah.johnson@school.test  TEACHER');
  const s1 = await prisma.user.findUniqueOrThrow({ where: { id: student1 } });
  console.log(`  ${s1.email.padEnd(26)} STUDENT (has messages from their teacher)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
