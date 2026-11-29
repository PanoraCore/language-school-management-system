import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../test/server';
import { API, makeAuthUser, renderApp } from '../../../test/utils';

const employee = {
  id: 'e1',
  firstName: 'Laura',
  lastName: 'Martinez',
  email: 'laura@school.test',
  phone: null,
  role: 'TEACHER',
  profileImageId: null,
  isActive: true,
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  employeeProfile: {
    staffNumber: 'STF-0005',
    jobTitle: 'EFL Teacher',
    department: 'Teaching',
    specialization: null,
    startDate: null,
    permissions: [],
  },
  courseTeaching: [],
  documents: [],
  leaveRequests: [],
};

describe('Staff form', () => {
  it('saves edits without asking for a new password', async () => {
    const patched = vi.fn();
    server.use(
      http.get(`${API}/admin/employees/e1`, () => HttpResponse.json(employee)),
      http.patch(`${API}/admin/employees/e1`, async ({ request }) => {
        patched(await request.json());
        return HttpResponse.json(employee);
      }),
    );
    renderApp('/admin/staff/e1/edit', makeAuthUser('ADMIN'));
    const title = await screen.findByLabelText(/Job title/);
    await waitFor(() => expect(title).toHaveValue('EFL Teacher'));
    await userEvent.clear(title);
    await userEvent.type(title, 'Senior Teacher');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(patched).toHaveBeenCalled());
    expect(patched.mock.calls[0][0]).toMatchObject({ jobTitle: 'Senior Teacher' });
    expect(patched.mock.calls[0][0]).not.toHaveProperty('password');
    expect(screen.queryByText('At least 8 characters')).not.toBeInTheDocument();
  });

  it('still checks a new password when one is typed', async () => {
    server.use(http.get(`${API}/admin/employees/e1`, () => HttpResponse.json(employee)));
    renderApp('/admin/staff/e1/edit', makeAuthUser('ADMIN'));
    await waitFor(async () => expect(await screen.findByLabelText(/Job title/)).toHaveValue('EFL Teacher'));
    await userEvent.type(screen.getByLabelText(/New password/), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('At least 8 characters')).toBeInTheDocument();
  });

  it('uploads documents chosen while creating a staff member', async () => {
    // read the raw multipart body: jsdom File objects can't be re-parsed by Node's FormData parser
    const uploads: string[] = [];
    server.use(
      http.post(`${API}/admin/employees`, () => HttpResponse.json({ ...employee, id: 'new1' }, { status: 201 })),
      http.post(`${API}/admin/employees/new1/documents`, async ({ request }) => {
        uploads.push(await request.text());
        return HttpResponse.json({}, { status: 201 });
      }),
      http.get(`${API}/admin/employees/new1`, () => HttpResponse.json({ ...employee, id: 'new1' })),
    );
    renderApp('/admin/staff/new', makeAuthUser('ADMIN'));
    await userEvent.type(await screen.findByLabelText(/First name/), 'Laura');
    await userEvent.type(screen.getByLabelText(/Last name/), 'Martinez');
    await userEvent.type(screen.getByLabelText(/^Email/), 'laura@school.test');
    await userEvent.type(screen.getByLabelText(/Temporary password/), 'Password1');

    await userEvent.upload(screen.getByLabelText('Choose documents'), [
      new File(['cv'], 'cv.pdf', { type: 'application/pdf' }),
      new File(['contract'], 'contract.pdf', { type: 'application/pdf' }),
    ]);
    await userEvent.type(screen.getByLabelText('Label for contract.pdf'), 'Contract');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(uploads).toHaveLength(2));
    expect(uploads[0]).toContain('filename="cv.pdf"');
    expect(uploads[0]).not.toContain('name="label"');
    expect(uploads[1]).toContain('filename="contract.pdf"');
    expect(uploads[1]).toMatch(/name="label"\r\n\r\nContract/);
  });
});
