import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaPlus } from 'react-icons/fa';
import { CEFR_LEVELS, COURSE_STATUSES } from '@lsms/shared';
import { useGet } from '../../../api/hooks';
import type { CourseListItem, Paginated } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, PageHeader, StatusBadge } from '../../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../../components/ui/DataTable';
import { dayName, enumLabel, formatDate, fullName } from '../../../lib/format';

export function CoursesListPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const list = useListState({ sort: 'startDate', order: 'desc' });
  const [status, setStatus] = useState('');
  const [level, setLevel] = useState('');
  const courses = useGet<Paginated<CourseListItem>>('/admin/courses', {
    ...list.params,
    status: status || undefined,
    level: level || undefined,
  });

  const columns: Column<CourseListItem>[] = [
    {
      key: 'name',
      header: 'Course',
      sortKey: 'name',
      render: (c) => (
        <span>
          <strong style={{ display: 'block' }}>{c.name}</strong>
          <span className="small muted">{c.code}</span>
        </span>
      ),
    },
    { key: 'level', header: 'Level', sortKey: 'level', render: (c) => (c.level ? <Badge tone="navy">{c.level}</Badge> : '—') },
    {
      key: 'teachers',
      header: 'Teachers',
      render: (c) => c.teachers.map((t) => fullName(t.teacher) + (t.isLead && c.teachers.length > 1 ? ' (lead)' : '')).join(', ') || '—',
    },
    {
      key: 'schedule',
      header: 'Schedule',
      render: (c) =>
        c.slots.length ? (
          <span className="small">
            {c.slots.map((s) => `${dayName(s.dayOfWeek, true)} ${s.startTime}`).join(', ')}
          </span>
        ) : (
          <span className="faint small">Not scheduled</span>
        ),
    },
    { key: 'dates', header: 'Dates', sortKey: 'startDate', render: (c) => <span className="nowrap">{formatDate(c.startDate)} – {formatDate(c.endDate)}</span> },
    {
      key: 'students',
      header: 'Students',
      className: 'num',
      render: (c) => `${c._count.enrolments}${c.maxStudents ? ` / ${c.maxStudents}` : ''}`,
    },
    { key: 'status', header: 'Status', sortKey: 'status', render: (c) => <StatusBadge value={c.status} /> },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Organisation' }, { label: 'Course List' }]} />
      <PageHeader
        title="Courses"
        actions={
          can('COURSES') && (
            <Link to="/admin/courses/new" className="btn">
              <FaPlus /> Add course
            </Link>
          )
        }
      />
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search courses…" />
          <select className="select" style={{ width: 150 }} aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Current (not archived)</option>
            {COURSE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {enumLabel(s)}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 120 }} aria-label="Filter by level" value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">All levels</option>
            {CEFR_LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
        <DataTable
          rows={courses.data?.items}
          columns={columns}
          rowKey={(c) => c.id}
          sort={list.sort}
          onSort={list.setSort}
          onRowClick={(c) => navigate(`/admin/courses/${c.id}`)}
          loading={courses.isLoading}
          error={courses.error}
          caption="Courses"
        />
        {courses.data && <Pagination page={list.page} pageSize={list.pageSize} total={courses.data.total} onPage={list.setPage} />}
      </Card>
    </>
  );
}
