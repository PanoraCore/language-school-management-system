import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaPlus } from 'react-icons/fa';
import { EMPLOYEE_ROLES, PERMISSION_LABELS } from '@lsms/shared';
import { useGet } from '../../../api/hooks';
import type { EmployeeListItem, Paginated } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, PageHeader, PersonName } from '../../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../../components/ui/DataTable';
import { enumLabel } from '../../../lib/format';

export function StaffListPage() {
  const navigate = useNavigate();
  const list = useListState({ sort: 'name', order: 'asc' });
  const [role, setRole] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const staff = useGet<Paginated<EmployeeListItem>>('/admin/employees', {
    ...list.params,
    role: role || undefined,
    active: showInactive ? false : undefined,
  });

  const columns: Column<EmployeeListItem>[] = [
    { key: 'name', header: 'Name', sortKey: 'name', render: (e) => <PersonName user={e} sub={e.email} /> },
    { key: 'number', header: 'Staff no.', sortKey: 'staffNumber', render: (e) => e.employeeProfile?.staffNumber ?? '—' },
    {
      key: 'role',
      header: 'Role',
      sortKey: 'role',
      render: (e) => <Badge tone={e.role === 'ADMIN' ? 'danger' : e.role === 'TEACHER' ? 'navy' : 'info'}>{enumLabel(e.role)}</Badge>,
    },
    {
      key: 'title',
      header: 'Job title',
      render: (e) => (
        <span>
          {e.employeeProfile?.jobTitle ?? '—'}
          {e.employeeProfile?.specialization && <span className="small muted"> · {e.employeeProfile.specialization}</span>}
        </span>
      ),
    },
    {
      key: 'access',
      header: 'Courses / access',
      render: (e) =>
        e.role === 'TEACHER' ? (
          <div className="chip-list">
            {e.courseTeaching
              .filter((c) => c.course.status === 'ACTIVE')
              .map((c) => (
                <Badge key={c.course.id}>{c.course.code}</Badge>
              ))}
          </div>
        ) : e.role === 'ADMIN' ? (
          <span className="small muted">Full access</span>
        ) : (
          <span className="small muted">{e.employeeProfile?.permissions.map((p) => PERMISSION_LABELS[p]).join(', ') || 'No areas'}</span>
        ),
    },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Staff' }, { label: 'Staff List' }]} />
      <PageHeader
        title="Staff"
        subtitle="Office staff, teachers and administrators"
        actions={
          <Link to="/admin/staff/new" className="btn">
            <FaPlus /> Add staff
          </Link>
        }
      />
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search staff…" />
          <select className="select" style={{ width: 150 }} aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">All roles</option>
            {EMPLOYEE_ROLES.map((r) => (
              <option key={r} value={r}>
                {enumLabel(r)}
              </option>
            ))}
          </select>
          <label className="checkbox">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive
          </label>
        </div>
        <DataTable
          rows={staff.data?.items}
          columns={columns}
          rowKey={(e) => e.id}
          sort={list.sort}
          onSort={list.setSort}
          onRowClick={(e) => navigate(`/admin/staff/${e.id}`)}
          loading={staff.isLoading}
          error={staff.error}
          caption="Staff"
        />
        {staff.data && <Pagination page={list.page} pageSize={list.pageSize} total={staff.data.total} onPage={list.setPage} />}
      </Card>
    </>
  );
}
