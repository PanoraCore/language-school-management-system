import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { AdminDashboard, StudentDashboard, TeacherDashboard } from '../api/types';
import { addDays, todayIso } from '../lib/format';
import { server } from '../test/server';
import { API, makeAuthUser, renderApp, userRef } from '../test/utils';

const counts = { PRESENT: 40, LATE: 5, ABSENT: 5, EXCUSED: 2 };
const teacher = userRef('t1', 'Sarah', 'Johnson', 'TEACHER');
const lesson = {
  id: 'l1',
  courseId: 'c1',
  slotId: 's1',
  date: todayIso(),
  startTime: '09:00',
  endTime: '11:00',
  status: 'SCHEDULED' as const,
  cancelReason: null,
  topic: null,
  course: { id: 'c1', code: 'GE-B1', name: 'General English' },
  room: { id: 'r1', name: 'Room 1' },
  teacher,
  _count: { attendance: 0 },
};

describe('dashboards', () => {
  it('admin: finance, attendance, things to do and staff absence', async () => {
    const data: AdminDashboard = {
      counts: { students: 40, employees: 11, activeCourses: 8, lessonsToday: 6 },
      attendance: { rate: 90, counts, marked: 52 },
      finance: { received: 5000, outstanding: 1200, overdue: 300, moneyIn: 5200, moneyOut: 800 },
      tasks: [
        {
          id: 'task1',
          title: 'Chase unpaid invoices',
          description: null,
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          dueDate: addDays(todayIso(), 3),
          category: null,
          assignee: userRef('f', 'Tom', 'Okafor', 'STAFF'),
          createdBy: userRef('admin-1', 'Alex', 'Tester', 'ADMIN'),
          completedAt: null,
          createdAt: todayIso(),
        },
      ],
      staffAbsence: [
        {
          id: 'lv1',
          type: 'MATERNITY',
          startDate: todayIso(),
          endDate: addDays(todayIso(), 90),
          status: 'APPROVED',
          reason: null,
          employee: { ...userRef('e1', 'Zeynep', 'Kaya', 'TEACHER'), employeeProfile: { jobTitle: 'EFL Teacher', department: 'Teaching' } },
        },
      ],
      upcomingEvents: [],
      upcomingMeetings: [],
      unreadMessages: 0,
    };
    server.use(http.get(`${API}/admin/dashboard`, () => HttpResponse.json(data)));
    renderApp('/admin', makeAuthUser('ADMIN'));
    expect(await screen.findByText('Hello, Alex')).toBeInTheDocument();
    expect(screen.getByText('Finance · this month')).toBeInTheDocument();
    expect(screen.getByText('£5,000.00')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();
    expect(screen.getByText('Chase unpaid invoices')).toBeInTheDocument();
    expect(screen.getByText('To Tom Okafor')).toBeInTheDocument();
    expect(screen.getByText('Zeynep Kaya')).toBeInTheDocument();
    expect(screen.getByText('Maternity')).toBeInTheDocument();
  });

  it('admin without finance permission sees a placeholder instead of figures', async () => {
    server.use(
      http.get(`${API}/admin/dashboard`, () =>
        HttpResponse.json({
          counts: { students: 1, employees: 1, activeCourses: 1, lessonsToday: 0 },
          attendance: { rate: null, counts: { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 }, marked: 0 },
          finance: null,
          tasks: [],
          staffAbsence: [],
          upcomingEvents: [],
          upcomingMeetings: [],
          unreadMessages: 0,
        }),
      ),
    );
    renderApp('/admin', makeAuthUser('STAFF', { permissions: ['STUDENTS'] }));
    expect(await screen.findByText('Finance figures are visible to finance staff.')).toBeInTheDocument();
  });

  it("teacher: today's lessons, registers and marking", async () => {
    const data: TeacherDashboard = {
      courses: [{ id: 'c1', code: 'GE-B1', name: 'General English', status: 'ACTIVE', _count: { enrolments: 9 } }],
      lessonsToday: [lesson],
      awaitingRegister: [{ ...lesson, id: 'l0', date: addDays(todayIso(), -1) }],
      submissionsToMark: {
        count: 1,
        items: [
          {
            id: 'sub1',
            assignmentId: 'hw1',
            studentId: 's1',
            text: null,
            submittedAt: todayIso(),
            isLate: true,
            status: 'SUBMITTED',
            score: null,
            feedback: null,
            gradedAt: null,
            files: [],
            student: userRef('s1', 'Ana', 'Silva'),
            assignment: { id: 'hw1', title: 'Essay', course: { code: 'GE-B1' } },
          },
        ],
      },
      upcomingMeetings: [],
      tasks: [],
      unreadMessages: 4,
    };
    server.use(http.get(`${API}/teacher/dashboard`, () => HttpResponse.json(data)));
    renderApp('/teacher', makeAuthUser('TEACHER'));
    expect(await screen.findByText("Today's lessons")).toBeInTheDocument();
    expect(screen.getByText('09:00–11:00 · GE-B1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Take register' })).toHaveAttribute('href', '/teacher/lessons/l0');
    expect(screen.getByText('Ana Silva')).toBeInTheDocument();
    expect(screen.getByText('Late')).toBeInTheDocument();
  });

  it('student: lessons, homework, grades and important dates', async () => {
    const data: StudentDashboard = {
      nextLessons: [lesson],
      homeworkDue: [
        {
          id: 'hw1',
          courseId: 'c1',
          title: 'Reading worksheet',
          instructions: '',
          dueAt: `${addDays(todayIso(), -1)}T17:00:00Z`,
          maxScore: 20,
          allowLate: true,
          publishedAt: todayIso(),
          files: [],
          course: { id: 'c1', code: 'GE-B1', name: 'General English' },
          overdue: true,
        },
      ],
      recentGrades: [
        {
          course: { id: 'c1', code: 'GE-B1', name: 'General English' },
          assessment: {
            id: 'a1',
            courseId: 'c1',
            title: 'Progress test 1',
            type: 'TEST',
            description: null,
            date: todayIso(),
            maxScore: 100,
            weight: 20,
            resultsPublished: true,
            grade: { id: 'g1', assessmentId: 'a1', studentId: 's1', score: 78, cefrLevel: 'B1', comment: null },
          },
        },
      ],
      courseAverages: [{ course: { id: 'c1', code: 'GE-B1', name: 'General English' }, average: 78 }],
      attendance: { counts, rate: 90 },
      importantDates: [{ id: 'x', date: addDays(todayIso(), 10), type: 'EXAM', title: 'Final exam', course: { id: 'c1', code: 'GE-B1', name: 'General English' } }],
      unreadMessages: 0,
    };
    server.use(http.get(`${API}/student/dashboard`, () => HttpResponse.json(data)));
    renderApp('/student', makeAuthUser('STUDENT'));
    expect(await screen.findByText('Hi Ana 👋')).toBeInTheDocument();
    expect(screen.getByText('Reading worksheet')).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText('Progress test 1')).toBeInTheDocument();
    expect(screen.getByText('Final exam')).toBeInTheDocument();
    expect(screen.getByText('Exam')).toBeInTheDocument();
    expect(screen.getByText('78%')).toBeInTheDocument();
  });
});
