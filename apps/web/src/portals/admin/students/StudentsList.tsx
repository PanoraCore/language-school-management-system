import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaPlus } from 'react-icons/fa';
import { CEFR_LEVELS } from '@lsms/shared';
import { useGet } from '../../../api/hooks';
import type { Paginated, StudentListItem } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, PageHeader, PersonName } from '../../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../../components/ui/DataTable';

export function StudentsListPage() {
  const navigate = useNavigate();
  const list = useListState({ sort: 'name', order: 'asc' });
  const [level, setLevel] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const students = useGet<Paginated<StudentListItem>>('/admin/students', {
    ...list.params,
    level: level || undefined,
    active: showInactive ? false : undefined,
  });

  const columns: Column<StudentListItem>[] = [
    {
      key: 'name',
      header: 'Name',
      sortKey: 'name',
      render: (s) => <PersonName user={s} sub={s.email} />,
    },
    { key: 'number', header: 'Student no.', sortKey: 'studentNumber', render: (s) => s.studentProfile?.studentNumber ?? '—' },
    { key: 'level', header: 'Level', render: (s) => (s.studentProfile?.cefrLevel ? <Badge tone="navy">{s.studentProfile.cefrLevel}</Badge> : '—') },
    { key: 'nationality', header: 'Nationality', render: (s) => s.studentProfile?.nationality ?? '—' },
    {
      key: 'courses',
      header: 'Current courses',
      render: (s) =>
        s.enrolments.length ? (
          <div className="chip-list">
            {s.enrolments.map((e) => (
              <Badge key={e.course.id}>{e.course.code}</Badge>
            ))}
          </div>
        ) : (
          <span className="faint">None</span>
        ),
    },
    { key: 'phone', header: 'Phone', render: (s) => s.phone ?? '—' },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Student' }, { label: 'Students List' }]} />
      <PageHeader
        title="Students"
        subtitle={students.data ? `${students.data.total} ${showInactive ? 'inactive' : 'active'} students` : undefined}
        actions={
          <Link to="/admin/students/new" className="btn">
            <FaPlus /> Add student
          </Link>
        }
      />
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search name, email, phone or number…" />
          <select className="select" style={{ width: 140 }} aria-label="Filter by level" value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">All levels</option>
            {CEFR_LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <label className="checkbox">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive
          </label>
        </div>
        <DataTable
          rows={students.data?.items}
          columns={columns}
          rowKey={(s) => s.id}
          sort={list.sort}
          onSort={list.setSort}
          onRowClick={(s) => navigate(`/admin/students/${s.id}`)}
          loading={students.isLoading}
          error={students.error}
          empty="No students match"
          caption="Students"
        />
        {students.data && <Pagination page={list.page} pageSize={list.pageSize} total={students.data.total} onPage={list.setPage} />}
      </Card>
    </>
  );
}
