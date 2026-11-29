import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { Permission } from '@lsms/shared';
import { server } from '../../test/server';
import { API, makeAuthUser, renderWithProviders } from '../../test/utils';
import { filterNav, navFor } from './nav';
import { Sidebar } from './Sidebar';

const labels = (role: Parameters<typeof navFor>[0], perms: Permission[]) =>
  filterNav(navFor(role), (p) => role === 'ADMIN' || perms.includes(p)).map((i) => i.label);

describe('filterNav', () => {
  it('shows administrators every admin section', () => {
    expect(labels('ADMIN', [])).toEqual(['Dashboard', 'Organisation', 'Staff', 'Student', 'Finance', 'Accommodation', 'Work', 'Messages']);
  });

  it('hides sections a staff member has no permission for', () => {
    const l = labels('STAFF', ['STUDENTS']);
    expect(l).toContain('Student');
    expect(l).not.toContain('Finance');
    expect(l).not.toContain('Accommodation');
    expect(l).not.toContain('Staff');
  });

  it('filters individual links inside a section', () => {
    const staff = filterNav(navFor('STAFF'), (p) => p === 'MEETINGS_TASKS').find((i) => i.label === 'Staff');
    expect(staff?.children?.map((c) => c.label)).toEqual(['Staff Leave']);
  });

  it('gives teachers and students their own menus', () => {
    expect(labels('TEACHER', [])).toEqual(['Dashboard', 'My Courses', 'Timetable', 'Tasks', 'Leave', 'Messages', 'Profile']);
    expect(labels('STUDENT', [])).toContain('Important Dates');
    expect(labels('STUDENT', [])).not.toContain('Tasks');
  });
});

describe('<Sidebar />', () => {
  it('renders the portal name, user and an unread badge', async () => {
    renderWithProviders(<Sidebar />, { user: makeAuthUser('TEACHER') });
    server.use(http.get(`${API}/messages/unread-count`, () => HttpResponse.json({ unread: 3 })));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getByText('Teacher portal')).toBeInTheDocument();
    expect(within(nav).getByText('Sarah Tester')).toBeInTheDocument();
    expect(await within(nav).findByLabelText('3 unread')).toBeInTheDocument();
  });

  it('expands a section to show its links', async () => {
    renderWithProviders(<Sidebar />, { user: makeAuthUser('ADMIN') });
    const button = await screen.findByRole('button', { name: /Finance/ });
    expect(screen.queryByRole('link', { name: 'Invoices' })).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(screen.getByRole('link', { name: 'Invoices' })).toHaveAttribute('href', '/admin/finance/invoices');
  });
});
