import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { Lesson } from '../../../api/types';
import { addDays, startOfWeek, todayIso } from '../../../lib/format';
import { server } from '../../../test/server';
import { API, makeAuthUser, renderApp, userRef } from '../../../test/utils';

const monday = startOfWeek(todayIso());
const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: 'l1',
  courseId: 'c1',
  slotId: 's1',
  date: addDays(monday, 1),
  startTime: '09:00',
  endTime: '11:00',
  status: 'SCHEDULED',
  cancelReason: null,
  topic: null,
  course: { id: 'c1', code: 'GE-B1', name: 'General English' },
  room: null,
  teacher: null,
  _count: { attendance: 0 },
  ...over,
});

function mockTimetable(lessons: Lesson[]) {
  server.use(
    http.get(`${API}/admin/timetable/lessons`, () => HttpResponse.json(lessons)),
    http.get(`${API}/admin/lookup/courses`, () =>
      HttpResponse.json([{ id: 'c1', code: 'GE-B1', name: 'General English', status: 'ACTIVE', price: null }]),
    ),
    http.get(`${API}/admin/lookup/employees`, () => HttpResponse.json([])),
    http.get(`${API}/admin/lookup/rooms`, () => HttpResponse.json([{ id: 'r1', name: 'Room 1', capacity: 12 }])),
    http.get(`${API}/admin/courses/c1`, () =>
      HttpResponse.json({
        id: 'c1',
        code: 'GE-B1',
        name: 'General English',
        startDate: addDays(monday, -30),
        endDate: addDays(monday, 60),
        teachers: [{ isLead: true, teacher: { ...userRef('t1', 'Sarah', 'Johnson', 'TEACHER'), email: 'x', employeeProfile: null } }],
      }),
    ),
  );
}

const admin = makeAuthUser('ADMIN');

describe('Timetable', () => {
  it('adds a weekly lesson for a course', async () => {
    mockTimetable([]);
    const body = vi.fn();
    server.use(
      http.post(`${API}/admin/courses/c1/slots`, async ({ request }) => {
        body(await request.json());
        return HttpResponse.json({ slot: {}, generated: { created: 8, updated: 0, removed: 0 }, clashes: [] }, { status: 201 });
      }),
    );
    renderApp('/admin/timetable', admin);
    await userEvent.click(await screen.findByRole('button', { name: /Add lesson/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add lesson' });
    await userEvent.selectOptions(within(dialog).getByLabelText(/Course/), 'c1');
    await userEvent.clear(within(dialog).getByLabelText(/Day \(from this date\)/));
    await userEvent.type(within(dialog).getByLabelText(/Day \(from this date\)/), addDays(monday, 2)); // a Wednesday
    await userEvent.selectOptions(within(dialog).getByLabelText('Room'), 'r1');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Sarah Johnson' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/Teacher/), 't1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add weekly slot' }));

    await waitFor(() => expect(body).toHaveBeenCalled());
    expect(body.mock.calls[0][0]).toMatchObject({ dayOfWeek: 3, roomId: 'r1', teacherId: 't1' });
    expect(await screen.findByText(/8 lessons created/)).toBeInTheDocument();
  });

  it('adds a one-off lesson on a single date', async () => {
    mockTimetable([]);
    const body = vi.fn();
    server.use(
      http.post(`${API}/admin/courses/c1/lessons`, async ({ request }) => {
        body(await request.json());
        return HttpResponse.json({ lesson: {}, clashes: [] }, { status: 201 });
      }),
    );
    renderApp('/admin/timetable', admin);
    await userEvent.click(await screen.findByRole('button', { name: /Add lesson/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add lesson' });
    await userEvent.selectOptions(within(dialog).getByLabelText(/Course/), 'c1');
    await userEvent.click(within(dialog).getByLabelText('Just this date'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add lesson' }));
    await waitFor(() => expect(body).toHaveBeenCalled());
    expect(body.mock.calls[0][0]).toMatchObject({ startTime: '09:00', endTime: '11:00' });
    expect(body.mock.calls[0][0]).toHaveProperty('date');
  });

  it('deletes a lesson or its whole weekly slot', async () => {
    mockTimetable([lesson()]);
    const deleted = vi.fn();
    server.use(
      http.delete(`${API}/admin/timetable/lessons/l1`, () => {
        deleted('lesson');
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(`${API}/admin/courses/c1/slots/s1`, () => {
        deleted('slot');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp('/admin/timetable', admin);
    await userEvent.click(await screen.findByRole('button', { name: /GE-B1/ }));
    await userEvent.click(screen.getByRole('button', { name: /Delete lesson/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deleted).toHaveBeenCalledWith('lesson'));

    await userEvent.click(await screen.findByRole('button', { name: /GE-B1/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove weekly slot' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove slot' }));
    await waitFor(() => expect(deleted).toHaveBeenCalledWith('slot'));
  });

  it("doesn't offer delete for a lesson that already has a register", async () => {
    mockTimetable([lesson({ _count: { attendance: 9 }, status: 'SCHEDULED' })]);
    renderApp('/admin/timetable', admin);
    await userEvent.click(await screen.findByRole('button', { name: /GE-B1/ }));
    expect(screen.queryByRole('button', { name: /Delete lesson/ })).not.toBeInTheDocument();
    expect(screen.getByText(/has a register, so it can be cancelled but not deleted/)).toBeInTheDocument();
  });

  it('hides editing tools from staff without the timetable permission', async () => {
    mockTimetable([lesson()]);
    renderApp('/admin/timetable', makeAuthUser('STAFF', { permissions: ['STUDENTS'] }));
    await screen.findByRole('button', { name: /GE-B1/ });
    expect(screen.queryByRole('button', { name: /Add lesson/ })).not.toBeInTheDocument();
  });
});
