import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { Assessment, Gradebook } from '../../../api/types';
import { server } from '../../../test/server';
import { API, makeAuthUser, renderWithProviders, userRef } from '../../../test/utils';
import { GradeEntry } from './GradebookTab';

const assessment: Assessment = {
  id: 'as1',
  courseId: 'c1',
  title: 'Midterm',
  type: 'MIDTERM',
  description: null,
  date: '2026-10-01',
  maxScore: 50,
  weight: 40,
  resultsPublished: false,
};

const gradebook: Gradebook = {
  assessments: [assessment],
  students: [
    {
      student: { ...userRef('s1', 'Ana', 'Silva'), studentProfile: { studentNumber: 'STU-0001' } },
      enrolmentStatus: 'ACTIVE',
      grades: {},
      average: null,
    },
    {
      student: { ...userRef('s2', 'Luca', 'Rossi'), studentProfile: { studentNumber: 'STU-0002' } },
      enrolmentStatus: 'ACTIVE',
      grades: { as1: { id: 'g', assessmentId: 'as1', studentId: 's2', score: 30, cefrLevel: 'B1', comment: 'Good' } },
      average: 60,
    },
  ],
};

describe('GradeEntry', () => {
  it('prefills existing grades', () => {
    renderWithProviders(<GradeEntry assessment={assessment} gradebook={gradebook} courseId="c1" onClose={() => {}} />, { user: makeAuthUser('TEACHER') });
    expect(screen.getByLabelText('Score for Luca Rossi')).toHaveValue(30);
    expect(screen.getByLabelText('Comment for Luca Rossi')).toHaveValue('Good');
  });

  it('blocks scores above the maximum', async () => {
    renderWithProviders(<GradeEntry assessment={assessment} gradebook={gradebook} courseId="c1" onClose={() => {}} />, { user: makeAuthUser('TEACHER') });
    await userEvent.type(screen.getByLabelText('Score for Ana Silva'), '51');
    expect(screen.getByText('0–50')).toBeInTheDocument();
    expect(screen.getByLabelText('Score for Ana Silva')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Save grades' })).toBeDisabled();
  });

  it('sends only the entered grades', async () => {
    const body = vi.fn();
    server.use(
      http.put(`${API}/teacher/assessments/as1/grades`, async ({ request }) => {
        body(await request.json());
        return HttpResponse.json(gradebook);
      }),
    );
    const onClose = vi.fn();
    renderWithProviders(<GradeEntry assessment={assessment} gradebook={gradebook} courseId="c1" onClose={onClose} />, { user: makeAuthUser('TEACHER') });
    await userEvent.type(screen.getByLabelText('Score for Ana Silva'), '42.5');
    await userEvent.selectOptions(screen.getByLabelText('Level for Ana Silva'), 'B2');
    await userEvent.click(screen.getByRole('button', { name: 'Save grades' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toHaveBeenCalledWith({
      grades: [
        { studentId: 's1', score: 42.5, cefrLevel: 'B2' },
        { studentId: 's2', score: 30, cefrLevel: 'B1', comment: 'Good' },
      ],
    });
  });

  it('reminds the teacher that results are hidden until published', () => {
    renderWithProviders(<GradeEntry assessment={assessment} gradebook={gradebook} courseId="c1" onClose={() => {}} />, { user: makeAuthUser('TEACHER') });
    expect(screen.getByText('Hidden from students until published')).toBeInTheDocument();
  });
});
