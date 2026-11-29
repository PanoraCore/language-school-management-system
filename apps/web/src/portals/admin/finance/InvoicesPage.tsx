import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FaFilePdf, FaPlus, FaTrash } from 'react-icons/fa';
import { INVOICE_STATUSES, type InvoiceCreateInput, type InvoiceLineInput, invoiceTotals, type InvoiceStatus } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { Invoice, InvoiceDetail, LookupCourse, LookupStudent, Paginated } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, Field, PageHeader, PersonName, StatusBadge } from '../../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../../components/ui/DataTable';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { downloadInvoicePdf } from '../../../lib/invoicePdf';
import { enumLabel, formatDate, fullName, money, todayIso } from '../../../lib/format';
import { PaymentForm } from './LedgerPages';

export function InvoicesPage() {
  const [params] = useSearchParams();
  const list = useListState({ sort: 'issueDate', order: 'desc' });
  const [status, setStatus] = useState<InvoiceStatus | ''>((params.get('status') as InvoiceStatus) ?? '');
  const studentId = params.get('student') ?? undefined;
  const invoices = useGet<Paginated<Invoice>>('/admin/finance/invoices', { ...list.params, status: status || undefined, studentId });
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const columns: Column<Invoice>[] = [
    { key: 'number', header: 'Invoice', sortKey: 'number', render: (i) => <strong>{i.number}</strong> },
    { key: 'student', header: 'Student', render: (i) => <PersonName user={i.student} sub={i.student.studentProfile?.studentNumber} /> },
    { key: 'issue', header: 'Issued', sortKey: 'issueDate', render: (i) => formatDate(i.issueDate) },
    { key: 'due', header: 'Due', sortKey: 'dueDate', render: (i) => formatDate(i.dueDate) },
    { key: 'total', header: 'Total', sortKey: 'total', className: 'num', render: (i) => money(i.total) },
    { key: 'balance', header: 'Balance', className: 'num', render: (i) => (i.balance > 0 ? <strong>{money(i.balance)}</strong> : money(0)) },
    { key: 'status', header: 'Status', sortKey: 'status', render: (i) => <StatusBadge value={i.status} /> },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Finance', to: '/admin/finance' }, { label: 'Invoices' }]} />
      <PageHeader
        title="Invoices"
        subtitle="Money owed by students"
        actions={
          <button type="button" className="btn" onClick={() => setCreating(true)}>
            <FaPlus /> New invoice
          </button>
        }
      />
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search number or student…" />
          <select className="select" style={{ width: 170 }} aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as InvoiceStatus | '')}>
            <option value="">All statuses</option>
            {INVOICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {enumLabel(s)}
              </option>
            ))}
          </select>
        </div>
        <DataTable
          rows={invoices.data?.items}
          columns={columns}
          rowKey={(i) => i.id}
          sort={list.sort}
          onSort={list.setSort}
          onRowClick={(i) => setOpenId(i.id)}
          loading={invoices.isLoading}
          error={invoices.error}
          empty="No invoices"
        />
        {invoices.data && <Pagination page={list.page} pageSize={list.pageSize} total={invoices.data.total} onPage={list.setPage} />}
      </Card>
      {creating && (
        <InvoiceForm
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setOpenId(id);
          }}
          defaultStudentId={studentId}
        />
      )}
      {openId && <InvoiceView id={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}

const emptyLine = (): InvoiceLineInput => ({ description: '', quantity: 1, unitPrice: 0, vatRate: 0 });

function InvoiceForm({ onClose, onCreated, defaultStudentId }: { onClose: () => void; onCreated: (id: string) => void; defaultStudentId?: string }) {
  const notify = useToast();
  const students = useGet<LookupStudent[]>('/admin/lookup/students');
  const courses = useGet<LookupCourse[]>('/admin/lookup/courses');
  const [studentId, setStudentId] = useState(defaultStudentId ?? '');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<InvoiceLineInput[]>([emptyLine()]);
  const totals = invoiceTotals(lines.map((l) => ({ quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0, vatRate: Number(l.vatRate) || 0 })));
  const create = useSend<InvoiceCreateInput, InvoiceDetail>('post', '/admin/finance/invoices', {
    invalidate: ['/admin/finance', '/admin/dashboard'],
    onSuccess: (inv) => {
      notify(`Invoice ${inv.number} created`);
      onCreated(inv.id);
    },
  });
  const setLine = (i: number, patch: Partial<InvoiceLineInput>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const addCourse = (courseId: string) => {
    const c = courses.data?.find((x) => x.id === courseId);
    if (c) setLines((ls) => [...ls.filter((l) => l.description), { description: `${c.name} tuition`, courseId: c.id, quantity: 1, unitPrice: c.price ?? 0, vatRate: 0 }]);
  };
  const valid = studentId && lines.length > 0 && lines.every((l) => l.description && Number(l.quantity) > 0);
  const submit = (issue: boolean) =>
    create.mutate(
      {
        studentId,
        issueDate,
        dueDate: dueDate || undefined,
        notes,
        issue,
        lines: lines.map((l) => ({ ...l, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), vatRate: Number(l.vatRate) })),
      },
      { onError: (e) => notify(errorMessage(e), 'error') },
    );

  return (
    <Modal
      title="New invoice"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={!valid || create.isPending} onClick={() => submit(false)}>
            Save as draft
          </button>
          <button type="button" className="btn" disabled={!valid || create.isPending} onClick={() => submit(true)}>
            Issue invoice
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Student" htmlFor="inv-student" required>
          <select id="inv-student" className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">Choose…</option>
            {students.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {fullName(s)} ({s.studentProfile?.studentNumber})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Add a course line" htmlFor="inv-course">
          <select id="inv-course" className="select" value="" onChange={(e) => addCourse(e.target.value)}>
            <option value="">Choose a course…</option>
            {courses.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name} {c.price ? `(${money(c.price)})` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Issue date" htmlFor="inv-issue">
          <input id="inv-issue" type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
        </Field>
        <Field label="Due date" htmlFor="inv-due" hint="Defaults to the school's payment terms">
          <input id="inv-due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
      </div>
      <div className="table-wrap" style={{ marginTop: 16 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Description</th>
              <th style={{ width: 80 }}>Qty</th>
              <th style={{ width: 120 }}>Unit £</th>
              <th style={{ width: 90 }}>VAT %</th>
              <th className="num" style={{ width: 110 }}>
                Total
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>
                  <input className="input" aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                </td>
                <td>
                  <input className="input" type="number" min={0} step="any" aria-label={`Line ${i + 1} quantity`} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value as unknown as number })} />
                </td>
                <td>
                  <input className="input" type="number" min={0} step="0.01" aria-label={`Line ${i + 1} unit price`} value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value as unknown as number })} />
                </td>
                <td>
                  <select className="select" aria-label={`Line ${i + 1} VAT`} value={l.vatRate} onChange={(e) => setLine(i, { vatRate: Number(e.target.value) })}>
                    <option value={0}>0</option>
                    <option value={5}>5</option>
                    <option value={20}>20</option>
                  </select>
                </td>
                <td className="num">{money(totals.lines[i]?.total ?? 0)}</td>
                <td>
                  <button type="button" className="icon-btn danger" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                    <FaTrash />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row-between" style={{ marginTop: 10 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines([...lines, emptyLine()])}>
          <FaPlus /> Add line
        </button>
        <div className="num" data-testid="invoice-totals">
          <div className="small muted">
            Subtotal {money(totals.subtotal)} · VAT {money(totals.vatTotal)}
          </div>
          <strong style={{ fontSize: 16 }}>Total {money(totals.total)}</strong>
        </div>
      </div>
      <Field label="Notes" htmlFor="inv-notes" className="full">
        <textarea id="inv-notes" className="textarea" style={{ minHeight: 60 }} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
    </Modal>
  );
}

function InvoiceView({ id, onClose }: { id: string; onClose: () => void }) {
  const notify = useToast();
  const invoice = useGet<InvoiceDetail>(`/admin/finance/invoices/${id}`);
  const [paying, setPaying] = useState(false);
  const [confirm, setConfirm] = useState<'VOID' | 'DELETE' | null>(null);
  const update = useSend<{ action: 'ISSUE' | 'VOID' }>('patch', `/admin/finance/invoices/${id}`, { invalidate: ['/admin/finance'] });
  const remove = useSend('delete', `/admin/finance/invoices/${id}`, { invalidate: ['/admin/finance'], onSuccess: onClose });
  const inv = invoice.data;
  const onError = (e: unknown) => notify(errorMessage(e), 'error');

  return (
    <Modal
      title={inv ? `Invoice ${inv.number}` : 'Invoice'}
      onClose={onClose}
      wide
      footer={
        inv && (
          <>
            {inv.status === 'DRAFT' && (
              <>
                <button type="button" className="btn btn-danger" onClick={() => setConfirm('DELETE')}>
                  Delete draft
                </button>
                <button type="button" className="btn" onClick={() => update.mutate({ action: 'ISSUE' }, { onError })}>
                  Issue
                </button>
              </>
            )}
            {!['DRAFT', 'VOID'].includes(inv.status) && inv.amountPaid === 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => setConfirm('VOID')}>
                Void
              </button>
            )}
            {['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(inv.status) && (
              <button type="button" className="btn" onClick={() => setPaying(true)}>
                Record payment
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => downloadInvoicePdf(inv).catch(onError)}>
              <FaFilePdf /> PDF
            </button>
          </>
        )
      }
    >
      {inv && (
        <div className="stack">
          <div className="row-between">
            <div>
              <PersonName user={inv.student} sub={inv.student.email} />
            </div>
            <div className="row">
              <StatusBadge value={inv.status} />
              <span className="small muted">
                Issued {formatDate(inv.issueDate)} · due {formatDate(inv.dueDate)}
              </span>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="num">Qty</th>
                  <th className="num">Unit</th>
                  <th className="num">VAT</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {inv.lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.description}</td>
                    <td className="num">{l.quantity}</td>
                    <td className="num">{money(l.unitPrice)}</td>
                    <td className="num">{l.vatRate}%</td>
                    <td className="num">{money(l.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="num">
            <div className="small muted">
              Subtotal {money(inv.subtotal)} · VAT {money(inv.vatTotal)} · Total <strong>{money(inv.total)}</strong>
            </div>
            <div style={{ fontSize: 16, marginTop: 4 }}>
              Paid {money(inv.amountPaid)} · <strong>Balance {money(inv.balance)}</strong>
            </div>
          </div>
          {inv.payments.length > 0 && (
            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>
                Payments
              </h3>
              <div className="list">
                {inv.payments.map((p) => (
                  <div key={p.id} className="list-row">
                    <strong>{p.reference}</strong>
                    <span className="muted">
                      {formatDate(p.date)} · {enumLabel(p.method)}
                    </span>
                    <span className="num">{money(p.amount)}</span>
                    <StatusBadge value={p.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
          {inv.notes && <p className="muted">{inv.notes}</p>}
        </div>
      )}
      {paying && inv && <PaymentForm defaults={{ invoiceId: inv.id, amount: inv.balance }} onClose={() => setPaying(false)} />}
      {confirm && (
        <ConfirmDialog
          title={confirm === 'VOID' ? 'Void invoice?' : 'Delete draft?'}
          message={confirm === 'VOID' ? 'The invoice stays on record but no longer counts as owed.' : 'This draft will be removed.'}
          confirmLabel={confirm === 'VOID' ? 'Void' : 'Delete'}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm === 'VOID') update.mutate({ action: 'VOID' }, { onError, onSettled: () => setConfirm(null) });
            else remove.mutate(undefined, { onError });
          }}
        />
      )}
    </Modal>
  );
}
