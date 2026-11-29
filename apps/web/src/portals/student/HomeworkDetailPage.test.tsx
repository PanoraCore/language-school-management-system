import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { StudentAssignment, Submission } from '../../api/types';
import { server } from '../../test/server';
import { API, makeAuthUser, renderWithProviders } from '../../test/utils';
import { SubmissionForm } from './HomeworkDetailPage';
import { homeworkState } from './StudentPortal';

const NOW = new Date('2026-10-10T12:00:00Z');
const assignment = (over: Partial<StudentAssignment> = {}): StudentAssignment => ({
  id: 'hw1',
  courseId: 'c1',
  title: 'Essay',
  instructions: 'Write 200 words',
  dueAt: '2026-10-12T17:00:00Z',
  maxScore: 20,
  allowLate: true,
  publishedAt: '2026-10-01T09:00:00Z',
  files: [],
  course: { id: 'c1', code: 'GE-B1', name: 'General English' },
  submission: null,
  ...over,
});
const submission = (over: Partial<Submission> = {}): Submission => ({
  id: 'sub1',
  assignmentId: 'hw1',
  studentId: 's1',
  text: 'My essay',
  submittedAt: '2026-10-09T10:00:00Z',
  isLate: false,
  status: 'SUBMITTED',
  score: null,
  feedback: null,
  gradedAt: null,
  files: [],
  ...over,
});
const student = makeAuthUser('STUDENT');

describe('SubmissionForm', () => {
  it('submits text before the deadline without a warning', async () => {
    const received = vi.fn();
    server.use(
      http.post(`${API}/student/assignments/hw1/submission`, async ({ request }) => {
        received((await request.formData()).get('text'));
        return HttpResponse.json(submission(), { status: 201 });
      }),
    );
    const onSubmitted = vi.fn();
    renderWithProviders(<SubmissionForm assignment={assignment()} now={NOW} onSubmitted={onSubmitted} />, { user: student });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Your answer'), 'Hello teacher');
    await userEvent.click(submit);
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
    expect(received).toHaveBeenCalledWith('Hello teacher');
  });

  it('warns and labels the button when the work will be late', () => {
    renderWithProviders(<SubmissionForm assignment={assignment({ dueAt: '2026-10-09T17:00:00Z' })} now={NOW} />, { user: student });
    expect(screen.getByRole('alert')).toHaveTextContent('it will be marked as late');
    expect(screen.getByRole('button', { name: 'Submit late' })).toBeInTheDocument();
  });

  it('closes submission when late work is not accepted', () => {
    renderWithProviders(<SubmissionForm assignment={assignment({ dueAt: '2026-10-09T17:00:00Z', allowLate: false })} now={NOW} />, { user: student });
    expect(screen.getByRole('alert')).toHaveTextContent("doesn't accept late submissions");
    expect(screen.queryByRole('button', { name: /Submit/ })).not.toBeInTheDocument();
  });

  it('offers to update an existing submission, but not once it has been marked', () => {
    const { unmount } = renderWithProviders(<SubmissionForm assignment={assignment({ submission: submission() })} now={NOW} />, { user: student });
    expect(screen.getByRole('button', { name: 'Update submission' })).toBeEnabled();
    expect(screen.getByLabelText('Your answer')).toHaveValue('My essay');
    unmount();
    renderWithProviders(<SubmissionForm assignment={assignment({ submission: submission({ status: 'RETURNED', score: 18 }) })} now={NOW} />, { user: student });
    expect(screen.getByText(/can no longer be changed/)).toBeInTheDocument();
  });
});

describe('homeworkState', () => {
  it('describes each stage', () => {
    expect(homeworkState(assignment(), NOW)).toEqual({ label: 'To do', tone: 'neutral' });
    expect(homeworkState(assignment({ dueAt: '2026-10-01T00:00:00Z' }), NOW).label).toBe('Overdue');
    expect(homeworkState(assignment({ dueAt: '2026-10-01T00:00:00Z', allowLate: false }), NOW).label).toBe('Missed');
    expect(homeworkState(assignment({ submission: submission({ isLate: true }) }), NOW).label).toBe('Submitted late');
    expect(homeworkState(assignment({ submission: submission({ status: 'RETURNED', score: 18 }) }), NOW).label).toBe('Marked 18/20');
  });
});
