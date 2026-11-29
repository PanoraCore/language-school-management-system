import { useState } from 'react';
import { FaCheck, FaPlus, FaTimes, FaTrash } from 'react-icons/fa';
import { LEAVE_STATUSES, type LeaveStatus } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { LeaveRequest, LookupEmployee } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, PageHeader, PersonName, StatusBadge } from '../../../components/ui/basic';
import { type Column, DataTable } from '../../../components/ui/DataTable';
import { useToast } from '../../../components/Toast';
import { LeaveForm } from '../../../features/leave/MyLeavePage';
import { addDays, enumLabel, formatDate, todayIso } from '../../../lib/format';

/** Staff absence: approve requests and record leave for anyone (the v1 "Staff Absence" card, in full). */
export function LeaveAdminPage() {
  const { user } = useAuth();
  const notify = useToast();
  const [status, setStatus] = useState<LeaveStatus | ''>('PENDING');
  const [recording, setRecording] = useState(false);
  const leave = useGet<LeaveRequest[]>('/admin/leave', {
    status: status || undefined,
    from: status === 'PENDING' ? undefined : addDays(todayIso(), -60),
  });
  const employees = useGet<LookupEmployee[]>('/admin/lookup/employees');
  const review = useSend<{ id: string; status: 'APPROVED' | 'REJECTED' }>('post', (v) => `/admin/leave/${v.id}/review`, {
    invalidate: ['/admin/leave', '/admin/dashboard'],
    body: (v) => ({ status: v.status }),
  });
  const remove = useSend<string>('delete', (id) => `/admin/leave/${id}`, { invalidate: ['/admin/leave', '/admin/dashboard'] });
  const onError = (e: unknown) => notify(errorMessage(e), 'error');

  const columns: Column<LeaveRequest>[] = [
    { key: 'who', header: 'Employee', render: (l) => l.employee && <PersonName user={l.employee} sub={l.employee.employeeProfile?.jobTitle} /> },
    { key: 'type', header: 'Type', render: (l) => enumLabel(l.type) },
    { key: 'dates', header: 'Dates', render: (l) => <span className="nowrap">{formatDate(l.startDate)} – {formatDate(l.endDate)}</span> },
    { key: 'reason', header: 'Reason', render: (l) => l.reason ?? '—' },
    { key: 'status', header: 'Status', render: (l) => <StatusBadge value={l.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'actions',
      render: (l) => (
        <>
          {l.status === 'PENDING' && l.employee?.id !== user?.id && (
            <>
              <button type="button" className="btn btn-sm" onClick={() => review.mutate({ id: l.id, status: 'APPROVED' }, { onError })}>
                <FaCheck /> Approve
              </button>{' '}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => review.mutate({ id: l.id, status: 'REJECTED' }, { onError })}>
                <FaTimes /> Reject
              </button>
            </>
          )}
          <button type="button" className="icon-btn danger" aria-label="Delete leave" onClick={() => remove.mutate(l.id, { onError })}>
            <FaTrash />
          </button>
        </>
      ),
    },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Staff' }, { label: 'Staff Leave' }]} />
      <PageHeader
        title="Staff leave"
        actions={
          <button type="button" className="btn" onClick={() => setRecording(true)}>
            <FaPlus /> Record leave
          </button>
        }
      />
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <select className="select" style={{ width: 180 }} aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as LeaveStatus | '')}>
            <option value="">All (last 60 days on)</option>
            {LEAVE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {enumLabel(s)}
              </option>
            ))}
          </select>
        </div>
        <DataTable rows={leave.data} columns={columns} rowKey={(l) => l.id} loading={leave.isLoading} error={leave.error} empty="Nothing here" />
      </Card>
      {recording && <LeaveForm endpoint="/admin/leave" employees={employees.data ?? []} onClose={() => setRecording(false)} />}
    </>
  );
}
