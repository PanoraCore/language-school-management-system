import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../../test/server';
import { API, makeAuthUser, renderApp, userRef } from '../../../test/utils';

describe('Invoices', () => {
  it('lists invoices and previews totals with VAT while creating one', async () => {
    server.use(
      http.get(`${API}/admin/finance/invoices`, () =>
        HttpResponse.json({
          items: [
            {
              id: 'i1',
              number: 'RLS-0001',
              studentId: 's1',
              issueDate: '2026-09-01',
              dueDate: '2026-10-01',
              status: 'PARTIALLY_PAID',
              subtotal: 1000,
              vatTotal: 0,
              total: 1000,
              notes: null,
              amountPaid: 400,
              balance: 600,
              student: { ...userRef('s1', 'Ana', 'Silva'), email: 'a@x', studentProfile: { studentNumber: 'STU-0001' } },
            },
          ],
          total: 1,
          page: 1,
          pageSize: 25,
        }),
      ),
      http.get(`${API}/admin/lookup/students`, () => HttpResponse.json([{ ...userRef('s1', 'Ana', 'Silva'), email: 'a@x', studentProfile: { studentNumber: 'STU-0001' } }])),
      http.get(`${API}/admin/lookup/courses`, () =>
        HttpResponse.json([{ id: 'c1', code: 'GE-B1', name: 'General English', status: 'ACTIVE', price: 1200 }]),
      ),
    );
    renderApp('/admin/finance/invoices', makeAuthUser('STAFF', { permissions: ['FINANCE'] }));

    const row = (await screen.findByText('RLS-0001')).closest('tr')!;
    expect(within(row).getByText('Partially Paid')).toBeInTheDocument();
    expect(within(row).getByText('£600.00')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /New invoice/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New invoice' });
    await userEvent.selectOptions(within(dialog).getByLabelText('Add a course line'), 'c1');
    expect(within(dialog).getByLabelText('Line 1 description')).toHaveValue('General English tuition');

    await userEvent.click(within(dialog).getByRole('button', { name: /Add line/ }));
    await userEvent.type(within(dialog).getByLabelText('Line 2 description'), 'Registration fee');
    await userEvent.clear(within(dialog).getByLabelText('Line 2 unit price'));
    await userEvent.type(within(dialog).getByLabelText('Line 2 unit price'), '50');
    await userEvent.selectOptions(within(dialog).getByLabelText('Line 2 VAT'), '20');

    const totals = within(dialog).getByTestId('invoice-totals');
    expect(totals).toHaveTextContent('Subtotal £1,250.00 · VAT £10.00');
    expect(totals).toHaveTextContent('Total £1,260.00');
    // no student picked yet
    expect(within(dialog).getByRole('button', { name: 'Issue invoice' })).toBeDisabled();
  });
});
