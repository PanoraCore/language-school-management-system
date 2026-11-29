import { useState } from 'react';
import { FaEdit, FaPaperclip, FaPlus, FaTrash } from 'react-icons/fa';
import {
  EXPENSE_CATEGORIES,
  type ExpenseInput,
  INCOME_CATEGORIES,
  type IncomeInput,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type PaymentInput,
} from '@lsms/shared';
import { api, errorMessage } from '../../../api/client';
import { toFormData, useGet, useInvalidate, useSend } from '../../../api/hooks';
import type { Expense, Income, Invoice, LookupStudent, Paginated, Payment } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, Field, PageHeader, StatusBadge } from '../../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../../components/ui/DataTable';
import { FileLink } from '../../../components/ui/files';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { enumLabel, formatDate, fullName, isoDateOf, money, todayIso } from '../../../lib/format';

// ─── Payments (money in from students) ────────────────────────────────────────

export function PaymentsPage() {
  const list = useListState({ sort: 'date', order: 'desc' });
  const payments = useGet<Paginated<Payment>>('/admin/finance/payments', list.params);
  const [editing, setEditing] = useState<Payment | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Payment | null>(null);
  const notify = useToast();
  const remove = useSend<string>('delete', (id) => `/admin/finance/payments/${id}`, { invalidate: ['/admin/finance'] });

  const columns: Column<Payment>[] = [
    { key: 'ref', header: 'Reference', sortKey: 'reference', render: (p) => <strong>{p.reference}</strong> },
    { key: 'date', header: 'Date', sortKey: 'date', render: (p) => formatDate(p.date) },
    { key: 'student', header: 'Student', render: (p) => fullName(p.student) },
    { key: 'invoice', header: 'Invoice', render: (p) => p.invoice?.number ?? '—' },
    { key: 'method', header: 'Method', render: (p) => enumLabel(p.method) },
    { key: 'amount', header: 'Amount', sortKey: 'amount', className: 'num', render: (p) => money(p.amount) },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge value={p.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'actions',
      render: (p) => (
        <>
          <button type="button" className="icon-btn" aria-label={`Edit ${p.reference}`} onClick={() => setEditing(p)}>
            <FaEdit />
          </button>
          <button type="button" className="icon-btn danger" aria-label={`Delete ${p.reference}`} onClick={() => setDeleting(p)}>
            <FaTrash />
          </button>
        </>
      ),
    },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Finance', to: '/admin/finance' }, { label: 'Payments' }]} />
      <PageHeader
        title="Payments"
        subtitle="Money received from students"
        actions={
          <button type="button" className="btn" onClick={() => setEditing('new')}>
            <FaPlus /> Record payment
          </button>
        }
      />
      <Card>
        <div style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search reference, invoice or student…" />
        </div>
        <DataTable rows={payments.data?.items} columns={columns} rowKey={(p) => p.id} sort={list.sort} onSort={list.setSort} loading={payments.isLoading} error={payments.error} />
        {payments.data && <Pagination page={list.page} pageSize={list.pageSize} total={payments.data.total} onPage={list.setPage} />}
      </Card>
      {editing && <PaymentForm payment={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDialog
          message={`Delete payment ${deleting.reference}? Its invoice balance will be updated.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </>
  );
}

export function PaymentForm({
  payment,
  defaults,
  onClose,
}: {
  payment?: Payment;
  defaults?: { invoiceId?: string; amount?: number };
  onClose: () => void;
}) {
  const notify = useToast();
  const students = useGet<LookupStudent[]>('/admin/lookup/students');
  const [form, setForm] = useState({
    studentId: payment?.studentId ?? '',
    invoiceId: payment?.invoiceId ?? defaults?.invoiceId ?? '',
    amount: String(payment?.amount ?? defaults?.amount ?? ''),
    date: payment ? isoDateOf(payment.date) : todayIso(),
    method: payment?.method ?? 'BANK_TRANSFER',
    status: payment?.status ?? 'COMPLETED',
    notes: payment?.notes ?? '',
  });
  const openInvoices = useGet<Paginated<Invoice>>(form.studentId && !defaults?.invoiceId ? '/admin/finance/invoices' : null, {
    studentId: form.studentId,
    pageSize: 50,
  });
  const save = useSend<PaymentInput>(payment ? 'patch' : 'post', payment ? `/admin/finance/payments/${payment.id}` : '/admin/finance/payments', {
    invalidate: ['/admin/finance', '/admin/dashboard'],
    onSuccess: () => {
      notify('Payment saved');
      onClose();
    },
  });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal
      title={payment ? `Edit ${payment.reference}` : 'Record payment'}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn"
          disabled={!(Number(form.amount) > 0) || save.isPending}
          onClick={() =>
            save.mutate(
              {
                studentId: form.studentId || null,
                invoiceId: form.invoiceId || null,
                amount: Number(form.amount),
                date: form.date,
                method: form.method as PaymentInput['method'],
                status: form.status as PaymentInput['status'],
                notes: form.notes,
              },
              { onError: (e) => notify(errorMessage(e), 'error') },
            )
          }
        >
          Save
        </button>
      }
    >
      <div className="form-grid">
        {!defaults?.invoiceId && (
          <>
            <Field label="Student" htmlFor="p-student">
              <select id="p-student" className="select" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value, invoiceId: '' })}>
                <option value="">Not linked</option>
                {students.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {fullName(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Against invoice" htmlFor="p-invoice">
              <select id="p-invoice" className="select" value={form.invoiceId} onChange={(e) => set('invoiceId', e.target.value)} disabled={!form.studentId}>
                <option value="">None</option>
                {openInvoices.data?.items
                  .filter((i) => !['DRAFT', 'VOID'].includes(i.status))
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.number} — {money(i.balance)} due
                    </option>
                  ))}
              </select>
            </Field>
          </>
        )}
        <Field label="Amount (£)" htmlFor="p-amount" required>
          <input id="p-amount" type="number" min="0.01" step="0.01" className="input" value={form.amount} onChange={(e) => set('amount', e.target.value)} />
        </Field>
        <Field label="Date" htmlFor="p-date">
          <input id="p-date" type="date" className="input" value={form.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Method" htmlFor="p-method">
          <select id="p-method" className="select" value={form.method} onChange={(e) => set('method', e.target.value)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {enumLabel(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" htmlFor="p-status">
          <select id="p-status" className="select" value={form.status} onChange={(e) => set('status', e.target.value)}>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {enumLabel(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notes" htmlFor="p-notes" className="full">
          <input id="p-notes" className="input" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

// ─── Income & expenses (shared list + form) ──────────────────────────────────

type LedgerKind = 'income' | 'expenses';

export function IncomePage() {
  return <LedgerPage kind="income" />;
}
export function ExpensesPage() {
  return <LedgerPage kind="expenses" />;
}

function LedgerPage({ kind }: { kind: LedgerKind }) {
  const isIncome = kind === 'income';
  const url = `/admin/finance/${kind}`;
  const list = useListState({ sort: 'date', order: 'desc' });
  const rows = useGet<Paginated<Income | Expense>>(url, list.params);
  const [editing, setEditing] = useState<Income | Expense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Income | Expense | null>(null);
  const notify = useToast();
  const remove = useSend<string>('delete', (id) => `${url}/${id}`, { invalidate: ['/admin/finance'] });

  const columns: Column<Income | Expense>[] = [
    { key: 'ref', header: 'Reference', render: (r) => <strong>{r.reference}</strong> },
    { key: 'date', header: 'Date', sortKey: 'date', render: (r) => formatDate(r.date) },
    {
      key: 'party',
      header: isIncome ? 'Source' : 'Supplier',
      sortKey: isIncome ? 'source' : 'supplier',
      render: (r) => ('source' in r ? r.source : r.supplier),
    },
    { key: 'category', header: 'Category', render: (r) => enumLabel(r.category) },
    { key: 'amount', header: 'Amount', sortKey: 'amount', className: 'num', render: (r) => money(r.amount) },
    ...(!isIncome
      ? [
          {
            key: 'files',
            header: 'Receipts',
            render: (r: Income | Expense) => ('files' in r && r.files.length ? r.files.map((f) => <FileLink key={f.file.id} file={f.file} />) : '—'),
          },
        ]
      : []),
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'actions',
      render: (r) => (
        <>
          <button type="button" className="icon-btn" aria-label={`Edit ${r.reference}`} onClick={() => setEditing(r)}>
            <FaEdit />
          </button>
          <button type="button" className="icon-btn danger" aria-label={`Delete ${r.reference}`} onClick={() => setDeleting(r)}>
            <FaTrash />
          </button>
        </>
      ),
    },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Finance', to: '/admin/finance' }, { label: isIncome ? 'Income' : 'Expenses' }]} />
      <PageHeader
        title={isIncome ? 'Other income' : 'Expenses'}
        subtitle={isIncome ? 'Grants, fees and other money in that is not a student invoice' : 'Money going out: rent, salaries, suppliers'}
        actions={
          <button type="button" className="btn" onClick={() => setEditing('new')}>
            <FaPlus /> {isIncome ? 'Add income' : 'Add expense'}
          </button>
        }
      />
      <Card>
        <div style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} />
        </div>
        <DataTable rows={rows.data?.items} columns={columns} rowKey={(r) => r.id} sort={list.sort} onSort={list.setSort} loading={rows.isLoading} error={rows.error} />
        {rows.data && <Pagination page={list.page} pageSize={list.pageSize} total={rows.data.total} onPage={list.setPage} />}
      </Card>
      {editing && <LedgerForm kind={kind} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDialog
          message={`Delete ${deleting.reference}?`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </>
  );
}

function LedgerForm({ kind, row, onClose }: { kind: LedgerKind; row: Income | Expense | null; onClose: () => void }) {
  const isIncome = kind === 'income';
  const url = `/admin/finance/${kind}`;
  const notify = useToast();
  const invalidate = useInvalidate();
  const [files, setFiles] = useState<File[]>([]);
  const [form, setForm] = useState({
    party: row ? ('source' in row ? row.source : row.supplier) : '',
    category: row?.category ?? 'OTHER',
    amount: row ? String(row.amount) : '',
    vatAmount: row && 'vatAmount' in row && row.vatAmount !== null ? String(row.vatAmount) : '',
    date: row ? isoDateOf(row.date) : todayIso(),
    method: row?.method ?? 'BANK_TRANSFER',
    description: row?.description ?? '',
    notes: row?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setBusy(true);
    const common = {
      category: form.category,
      amount: Number(form.amount),
      date: form.date,
      method: form.method,
      description: form.description,
      notes: form.notes,
    };
    const body: IncomeInput | ExpenseInput = isIncome
      ? ({ ...common, source: form.party } as IncomeInput)
      : ({ ...common, supplier: form.party, vatAmount: form.vatAmount ? Number(form.vatAmount) : undefined } as ExpenseInput);
    try {
      const { data } = row ? await api.patch<Expense>(`${url}/${row.id}`, body) : await api.post<Expense>(url, body);
      if (!isIncome && files.length) await api.post(`${url}/${data.id}/files`, toFormData({}, files));
      await invalidate(['/admin/finance']);
      notify('Saved');
      onClose();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const categories = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return (
    <Modal
      title={row ? `Edit ${row.reference}` : isIncome ? 'Add income' : 'Add expense'}
      onClose={onClose}
      footer={
        <button type="button" className="btn" disabled={busy || !form.party || !(Number(form.amount) > 0)} onClick={submit}>
          Save
        </button>
      }
    >
      <div className="form-grid">
        <Field label={isIncome ? 'Source' : 'Supplier'} htmlFor="lg-party" required>
          <input id="lg-party" className="input" value={form.party} onChange={(e) => set('party', e.target.value)} />
        </Field>
        <Field label="Category" htmlFor="lg-cat">
          <select id="lg-cat" className="select" value={form.category} onChange={(e) => set('category', e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {enumLabel(c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount (£)" htmlFor="lg-amount" required>
          <input id="lg-amount" type="number" min="0.01" step="0.01" className="input" value={form.amount} onChange={(e) => set('amount', e.target.value)} />
        </Field>
        {!isIncome ? (
          <Field label="of which VAT (£)" htmlFor="lg-vat">
            <input id="lg-vat" type="number" min="0" step="0.01" className="input" value={form.vatAmount} onChange={(e) => set('vatAmount', e.target.value)} />
          </Field>
        ) : (
          <span />
        )}
        <Field label="Date" htmlFor="lg-date">
          <input id="lg-date" type="date" className="input" value={form.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Method" htmlFor="lg-method">
          <select id="lg-method" className="select" value={form.method} onChange={(e) => set('method', e.target.value)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {enumLabel(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description" htmlFor="lg-desc" className="full">
          <input id="lg-desc" className="input" value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        {!isIncome && (
          <div className="full">
            <label className="field-label" style={{ display: 'block', marginBottom: 6 }}>
              <FaPaperclip /> Receipts / supplier invoices
            </label>
            {row && 'files' in row && row.files.map((f) => <FileLink key={f.file.id} file={f.file} />)}
            <input type="file" multiple aria-label="Attach receipts" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          </div>
        )}
      </div>
    </Modal>
  );
}
