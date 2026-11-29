import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/server';
import { API, makeAuthUser, renderApp } from '../test/utils';

const emptyStudentDashboard = {
  nextLessons: [],
  homeworkDue: [],
  recentGrades: [],
  courseAverages: [],
  attendance: { counts: { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 }, rate: null },
  importantDates: [],
  unreadMessages: 0,
};

describe('sign-in and routing', () => {
  it('sends anonymous visitors to the login page', async () => {
    renderApp('/admin', null);
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it.each([
    ['STUDENT', '/student', 'Hi Ana'],
    ['TEACHER', '/teacher', 'Sarah'],
  ] as const)('signs a %s in and opens their portal', async (role, _path, greeting) => {
    const user = makeAuthUser(role);
    renderApp('/login', null);
    server.use(
      http.post(`${API}/auth/login`, () => HttpResponse.json({ accessToken: 't', user })),
      http.get(`${API}/student/dashboard`, () => HttpResponse.json(emptyStudentDashboard)),
      http.get(`${API}/teacher/dashboard`, () =>
        HttpResponse.json({
          courses: [],
          lessonsToday: [],
          awaitingRegister: [],
          submissionsToMark: { count: 0, items: [] },
          upcomingMeetings: [],
          tasks: [],
          unreadMessages: 0,
        }),
      ),
    );
    await userEvent.type(await screen.findByLabelText('Email'), user.email);
    await userEvent.type(screen.getByLabelText('Password'), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(new RegExp(greeting))).toBeInTheDocument();
    expect(screen.getByText(role === 'STUDENT' ? 'Student portal' : 'Teacher portal')).toBeInTheDocument();
  });

  it('shows the API error when sign-in fails', async () => {
    renderApp('/login', null);
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } }, { status: 401 }),
      ),
    );
    await userEvent.type(await screen.findByLabelText('Email'), 'x@y.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('validates the form before calling the API', async () => {
    renderApp('/login', null);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
  });

  it("redirects users away from other roles' portals", async () => {
    server.use(http.get(`${API}/student/dashboard`, () => HttpResponse.json(emptyStudentDashboard)));
    renderApp('/admin/finance', makeAuthUser('STUDENT'));
    expect(await screen.findByText('Student portal')).toBeInTheDocument();
    expect(screen.queryByText('Admin portal')).not.toBeInTheDocument();
  });

  it('forces a password change when the account requires it', async () => {
    renderApp('/admin', makeAuthUser('STAFF', { mustChangePassword: true }));
    expect(await screen.findByText('Choose a new password')).toBeInTheDocument();
  });

  it('shows a friendly message for office pages the user lacks permission for', async () => {
    renderApp('/admin/finance', makeAuthUser('STAFF', { permissions: ['STUDENTS'] }));
    expect(await screen.findByText(/doesn't have access to this area/)).toBeInTheDocument();
  });

  it('restores the session on reload using the refresh cookie', async () => {
    server.use(http.get(`${API}/student/dashboard`, () => HttpResponse.json(emptyStudentDashboard)));
    renderApp('/student', makeAuthUser('STUDENT'));
    await waitFor(() => expect(screen.getByText(/Hi Ana/)).toBeInTheDocument());
  });
});
