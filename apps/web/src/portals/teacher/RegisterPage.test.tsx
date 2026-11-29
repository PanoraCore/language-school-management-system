import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Register } from '../../api/types';
import { addDays, todayIso } from '../../lib/format';
import { makeAuthUser, renderWithProviders, userRef } from '../../test/utils';
import { AttendanceSheet } from './RegisterPage';

const register = (date = todayIso(), marked = false): Register => ({
  lesson: {
    id: 'l1',
    courseId: 'c1',
    slotId: null,
    date,
    startTime: '09:00',
    endTime: '11:00',
    status: 'SCHEDULED',
    cancelReason: null,
    topic: null,
    course: { id: 'c1', code: 'GE-B1', name: 'General English' },
    room: null,
    teacher: null,
  },
  rows: [
    { student: { ...userRef('s1', 'Ana', 'Silva'), studentProfile: { studentNumber: 'STU-0001' } }, enrolmentStatus: 'ACTIVE', attendance: null },
    {
      student: { ...userRef('s2', 'Luca', 'Rossi'), studentProfile: { studentNumber: 'STU-0002' } },
      enrolmentStatus: 'ACTIVE',
      attendance: marked ? { id: 'a', status: 'ABSENT', minutesLate: null, note: 'Ill', markedAt: '' } : null,
    },
  ],
});

const teacher = makeAuthUser('TEACHER');

describe('AttendanceSheet', () => {
  it('marks everyone present, records a late arrival and saves', async () => {
    const onSave = vi.fn();
    renderWithProviders(<AttendanceSheet register={register()} onSave={onSave} />, { user: teacher });
    expect(screen.getByText('2 not marked yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save register' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Mark everyone else present' }));
    expect(screen.getByText('Everyone marked')).toBeInTheDocument();

    const luca = screen.getByRole('radiogroup', { name: 'Attendance for Luca Rossi' });
    await userEvent.click(luca.querySelector('[role=radio]:nth-child(2)')!); // Late
    await userEvent.type(screen.getByLabelText('Minutes late for Luca'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Save register' }));

    expect(onSave).toHaveBeenCalledWith([
      { studentId: 's1', status: 'PRESENT', minutesLate: undefined, note: undefined },
      { studentId: 's2', status: 'LATE', minutesLate: 10, note: undefined },
    ]);
  });

  it('keeps existing marks and only fills in the blanks', async () => {
    const onSave = vi.fn();
    renderWithProviders(<AttendanceSheet register={register(todayIso(), true)} onSave={onSave} />, { user: teacher });
    await userEvent.click(screen.getByRole('button', { name: 'Mark everyone else present' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save register' }));
    expect(onSave.mock.calls[0][0]).toEqual([
      { studentId: 's1', status: 'PRESENT', minutesLate: undefined, note: undefined },
      { studentId: 's2', status: 'ABSENT', minutesLate: undefined, note: 'Ill' },
    ]);
  });

  it("won't save a register for a future lesson", async () => {
    renderWithProviders(<AttendanceSheet register={register(addDays(todayIso(), 2))} onSave={() => {}} />, { user: teacher });
    await userEvent.click(screen.getByRole('button', { name: 'Mark everyone else present' }));
    expect(screen.getByRole('button', { name: 'Save register' })).toBeDisabled();
    expect(screen.getByText(/on or after the lesson day/)).toBeInTheDocument();
  });
});
