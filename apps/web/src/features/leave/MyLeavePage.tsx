import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FaPlus, FaTrash } from 'react-icons/fa';
import { LEAVE_TYPES, type LeaveRequestInput, leaveRequestSchema } from '@lsms/shared';
import { errorMessage } from '../../api/client';
import { useGet, useSend } from '../../api/hooks';
import type { LeaveRequest } from '../../api/types';
import { Card, Field, PageHeader, StatusBadge } from '../../components/ui/basic';
import { type Column, DataTable } from '../../components/ui/DataTable';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/Toast';
import { enumLabel, formatDate, fullName } from '../../lib/format';

const days = (l: LeaveRequest) =>
  Math.round((Date.parse(l.endDate) - Date.parse(l.startDate)) / 86_400_000) + 1;

/** Any employee: request leave and see the status of past requests. */
export function MyLeavePage() {
  const leave = useGet<LeaveRequest[]>('/me/leave');
  const [requesting, setRequesting] = useState(false);
  const [withdrawing, setWithdrawing] = useState<LeaveRequest | null>(null);
  const notify = useToast();
  const withdraw = useSend<string>('delete', (id) => `/me/leave/${id}`, { invalidate: ['/me/leave', '/admin/leave'] });

  const columns: Column<LeaveRequest>[] = [
    { key: 'type', header: 'Type', render: (l) => enumLabel(l.type) },
    { key: 'dates', header: 'Dates', render: (l) => `${formatDate(l.startDate)} – ${formatDate(l.endDate)}` },
    { key: 'days', header: 'Days', className: 'num', render: days },
    { key: 'reason', header: 'Reason', render: (l) => l.reason ?? '—' },
    {
      key: 'status',
      header: 'Status',
      render: (l) => (
        <span>
          <StatusBadge value={l.status} />
          {l.reviewedBy && <span className="small muted"> by {fullName(l.reviewedBy)}</span>}
        </span>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'actions',
      render: (l) =>
        l.status === 'PENDING' && (
          <button type="button" className="icon-btn danger" aria-label="Withdraw request" onClick={() => setWithdrawing(l)}>
            <FaTrash />
          </button>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="My leave"
        subtitle="Holiday, sickness and other absence"
        actions={
          <button type="button" className="btn" onClick={() => setRequesting(true)}>
            <FaPlus /> Request leave
          </button>
        }
      />
      <Card>
        <DataTable
          rows={leave.data ? [...leave.data].reverse() : undefined}
          columns={columns}
          rowKey={(l) => l.id}
          loading={leave.isLoading}
          error={leave.error}
          empty="You haven't requested any leave"
        />
      </Card>
      {requesting && <LeaveForm onClose={() => setRequesting(false)} endpoint="/me/leave" />}
      {withdrawing && (
        <ConfirmDialog
          title="Withdraw request?"
          message="Your manager will no longer see this request."
          confirmLabel="Withdraw"
          busy={withdraw.isPending}
          onCancel={() => setWithdrawing(null)}
          onConfirm={() =>
            withdraw.mutate(withdrawing.id, { onSuccess: () => setWithdrawing(null), onError: (e) => notify(errorMessage(e), 'error') })
          }
        />
      )}
    </>
  );
}

export function LeaveForm({
  onClose,
  endpoint,
  employees,
}: {
  onClose: () => void;
  endpoint: string;
  employees?: { id: string; firstName: string; lastName: string }[];
}) {
  const notify = useToast();
  const save = useSend<LeaveRequestInput>('post', endpoint, {
    invalidate: ['/me/leave', '/admin/leave', '/admin/dashboard'],
    onSuccess: () => {
      notify(employees ? 'Leave recorded' : 'Leave requested');
      onClose();
    },
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LeaveRequestInput>({ resolver: zodResolver(leaveRequestSchema) as never, defaultValues: { type: 'ANNUAL' } });

  return (
    <Modal
      title={employees ? 'Record leave' : 'Request leave'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="leave-form" className="btn" disabled={save.isPending}>
            {employees ? 'Save' : 'Send request'}
          </button>
        </>
      }
    >
      <form
        id="leave-form"
        className="form-grid"
        noValidate
        onSubmit={handleSubmit((v) => save.mutate(v, { onError: (e) => notify(errorMessage(e), 'error') }))}
      >
        {employees && (
          <Field label="Employee" htmlFor="l-emp" required className="full" error={errors.employeeId && 'Choose someone'}>
            <select id="l-emp" className="select" {...register('employeeId')}>
              <option value="">Choose…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {fullName(e)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Type" htmlFor="l-type" className="full">
          <select id="l-type" className="select" {...register('type')}>
            {LEAVE_TYPES.map((t) => (
              <option key={t} value={t}>
                {enumLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="From" htmlFor="l-start" required error={errors.startDate && 'Choose a date'}>
          <input id="l-start" type="date" className="input" {...register('startDate')} />
        </Field>
        <Field label="To" htmlFor="l-end" required error={errors.endDate?.message && (errors.endDate.message.includes('after') ? errors.endDate.message : 'Choose a date')}>
          <input id="l-end" type="date" className="input" {...register('endDate')} />
        </Field>
        <Field label="Reason" htmlFor="l-reason" className="full">
          <textarea id="l-reason" className="textarea" {...register('reason')} />
        </Field>
      </form>
    </Modal>
  );
}
