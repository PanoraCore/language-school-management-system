import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaEdit, FaUserSlash } from 'react-icons/fa';
import { PERMISSION_LABELS } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { EmployeeDetail } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Avatar, Badge, Card, EmptyState, PageHeader, QueryState, StatusBadge } from '../../../components/ui/basic';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { enumLabel, formatDate, fullName } from '../../../lib/format';
import { PersonDocuments, ProfilePhotoButton } from '../people/PersonFiles';

export function StaffDetailPage() {
  const { id } = useParams();
  const base = `/admin/employees/${id}`;
  const employee = useGet<EmployeeDetail>(base);
  const { user } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const [confirm, setConfirm] = useState(false);
  const deactivate = useSend('delete', base, {
    invalidate: ['/admin/employees'],
    onSuccess: () => {
      notify('Staff member deactivated');
      navigate('/admin/staff');
    },
  });

  return (
    <QueryState query={employee}>
      {(e) => (
        <>
          <Breadcrumb items={[{ label: 'Staff', to: '/admin/staff' }, { label: fullName(e) }]} />
          <PageHeader
            title={
              <span className="row">
                <Avatar user={e} size={48} /> {fullName(e)} {!e.isActive && <Badge tone="danger">Inactive</Badge>}
              </span>
            }
            subtitle={`${e.employeeProfile?.staffNumber ?? ''} · ${e.employeeProfile?.jobTitle ?? enumLabel(e.role)}`}
            actions={
              <>
                <ProfilePhotoButton base={base} />
                <Link to={`/admin/staff/${e.id}/edit`} className="btn btn-sm">
                  <FaEdit /> Edit
                </Link>
                {e.isActive && e.id !== user?.id && (e.role !== 'ADMIN' || user?.role === 'ADMIN') && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm(true)}>
                    <FaUserSlash /> Deactivate
                  </button>
                )}
              </>
            }
          />
          <div className="grid grid-2">
            <Card title="Details">
              <dl className="dl">
                <dt>Role</dt>
                <dd>{enumLabel(e.role)}</dd>
                <dt>Email</dt>
                <dd>{e.email}</dd>
                <dt>Phone</dt>
                <dd>{e.phone ?? '—'}</dd>
                <dt>Department</dt>
                <dd>{e.employeeProfile?.department ?? '—'}</dd>
                <dt>Specialisation</dt>
                <dd>{e.employeeProfile?.specialization ?? '—'}</dd>
                <dt>Start date</dt>
                <dd>{formatDate(e.employeeProfile?.startDate)}</dd>
                <dt>Last sign-in</dt>
                <dd>{e.lastLoginAt ? formatDate(e.lastLoginAt) : 'Never'}</dd>
                {e.role === 'STAFF' && (
                  <>
                    <dt>Can manage</dt>
                    <dd>
                      <div className="chip-list">
                        {e.employeeProfile?.permissions.length
                          ? e.employeeProfile.permissions.map((p) => <Badge key={p}>{PERMISSION_LABELS[p]}</Badge>)
                          : 'Nothing yet'}
                      </div>
                    </dd>
                  </>
                )}
              </dl>
            </Card>
            <div className="stack">
              {e.role === 'TEACHER' && (
                <Card title="Courses">
                  {e.courseTeaching.length === 0 ? (
                    <EmptyState>Not teaching any courses</EmptyState>
                  ) : (
                    <div className="list">
                      {e.courseTeaching.map((c) => (
                        <div key={c.course.id} className="list-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
                          <Link to={`/admin/courses/${c.course.id}`}>
                            <strong>{c.course.code}</strong> {c.course.name}
                          </Link>
                          {c.isLead ? <Badge tone="navy">Lead</Badge> : <span />}
                          <StatusBadge value={c.course.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
              <Card title="Leave">
                {e.leaveRequests.length === 0 ? (
                  <EmptyState>No leave recorded</EmptyState>
                ) : (
                  <div className="list">
                    {e.leaveRequests.map((l) => (
                      <div key={l.id} className="list-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
                        <span>{enumLabel(l.type)}</span>
                        <span className="small muted">
                          {formatDate(l.startDate)} – {formatDate(l.endDate)}
                        </span>
                        <StatusBadge value={l.status} />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
            <Card title="Documents" className="span-2">
              <PersonDocuments base={base} documents={e.documents} />
            </Card>
          </div>
          {confirm && (
            <ConfirmDialog
              title="Deactivate staff member?"
              message="They will be signed out and won't be able to sign in again. Their history is kept."
              confirmLabel="Deactivate"
              busy={deactivate.isPending}
              onCancel={() => setConfirm(false)}
              onConfirm={() => deactivate.mutate(undefined, { onError: (err) => notify(errorMessage(err), 'error') })}
            />
          )}
        </>
      )}
    </QueryState>
  );
}
