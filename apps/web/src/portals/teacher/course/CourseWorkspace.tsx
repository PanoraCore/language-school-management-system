import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useGet } from '../../../api/hooks';
import type { CourseAttendanceSummary, CourseDetail, Lesson } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, EmptyState, PageHeader, PersonName, QueryState, StatusBadge, Tabs } from '../../../components/ui/basic';
import { addDays, dayName, formatDate, fullName, isoDateOf, percent, todayIso } from '../../../lib/format';
import { GradebookTab } from './GradebookTab';
import { HomeworkTab } from './HomeworkTab';
import { ResourcesTab } from './ResourcesTab';

type Tab = 'students' | 'lessons' | 'homework' | 'resources' | 'grades';
const TABS: Tab[] = ['students', 'lessons', 'homework', 'resources', 'grades'];

export function CourseWorkspacePage() {
  const { courseId } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'students') as Tab;
  const course = useGet<CourseDetail>(`/teacher/courses/${courseId}`);

  return (
    <QueryState query={course}>
      {(c) => (
        <>
          <Breadcrumb items={[{ label: 'My Courses', to: '/teacher/courses' }, { label: c.code }]} />
          <PageHeader
            title={c.name}
            subtitle={
              <span className="row">
                {c.code} {c.level && <Badge tone="navy">{c.level}</Badge>} · {formatDate(c.startDate)} – {formatDate(c.endDate)} ·{' '}
                {c.slots.map((s) => `${dayName(s.dayOfWeek, true)} ${s.startTime}–${s.endTime}`).join(', ')}
              </span>
            }
          />
          <Tabs<Tab>
            active={tab}
            onChange={(t) => setParams({ tab: t })}
            tabs={[
              { id: 'students', label: `Students (${c.enrolments.filter((e) => e.status === 'ACTIVE').length})` },
              { id: 'lessons', label: 'Lessons & registers' },
              { id: 'homework', label: 'Homework' },
              { id: 'resources', label: 'Materials' },
              { id: 'grades', label: 'Grades' },
            ]}
          />
          {tab === 'students' && <StudentsTab course={c} />}
          {tab === 'lessons' && <LessonsTab courseId={c.id} />}
          {tab === 'homework' && <HomeworkTab courseId={c.id} />}
          {tab === 'resources' && <ResourcesTab courseId={c.id} />}
          {tab === 'grades' && <GradebookTab courseId={c.id} />}
        </>
      )}
    </QueryState>
  );
}

function StudentsTab({ course }: { course: CourseDetail }) {
  const summary = useGet<CourseAttendanceSummary>(`/teacher/courses/${course.id}/attendance`);
  const rates = new Map(summary.data?.students.map((s) => [s.student.id, s]));
  const active = course.enrolments.filter((e) => e.status !== 'WITHDRAWN');
  return (
    <Card
      title="Class list"
      actions={
        <span className="small muted">
          Co-teachers: {course.teachers.map((t) => fullName(t.teacher)).join(', ')}
        </span>
      }
    >
      {active.length === 0 ? (
        <EmptyState>No students yet</EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Level</th>
                <th className="num">Attendance</th>
                <th className="num">Absent</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {active.map((e) => {
                const r = rates.get(e.studentId);
                return (
                  <tr key={e.id}>
                    <td>
                      <Link to={`/teacher/students/${e.studentId}`}>
                        <PersonName user={e.student} sub={e.student.studentProfile?.studentNumber} />
                      </Link>
                    </td>
                    <td>{e.student.studentProfile?.cefrLevel ?? '—'}</td>
                    <td className="num">{percent(r?.rate)}</td>
                    <td className="num">{r?.counts.ABSENT ?? 0}</td>
                    <td>
                      <StatusBadge value={e.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {summary.data && <p className="small muted" style={{ marginTop: 10 }}>{summary.data.lessonsHeld} lessons held so far.</p>}
    </Card>
  );
}

function LessonsTab({ courseId }: { courseId: string }) {
  const [from, setFrom] = useState(addDays(todayIso(), -28));
  const lessons = useGet<Lesson[]>(`/teacher/courses/${courseId}/lessons`, { from, to: addDays(from, 56) });
  const today = todayIso();
  return (
    <Card
      title="Lessons"
      actions={
        <div className="row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFrom(addDays(from, -28))}>
            Earlier
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFrom(addDays(from, 28))}>
            Later
          </button>
        </div>
      }
    >
      <QueryState query={lessons}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState>No lessons in this period</EmptyState>
          ) : (
            <div className="list">
              {list.map((l) => {
                const date = isoDateOf(l.date);
                const due = date <= today && l.status === 'SCHEDULED' && l._count.attendance === 0;
                return (
                  <div key={l.id} className="list-row">
                    <strong>
                      {formatDate(l.date, { weekday: true })} {l.startTime}–{l.endTime}
                    </strong>
                    <span className="muted">
                      {l.topic ?? (l.cancelReason ? `Cancelled: ${l.cancelReason}` : 'No topic yet')} · {l.room?.name ?? 'No room'}
                    </span>
                    {due ? <Badge tone="warning">Register due</Badge> : <StatusBadge value={l.status} />}
                    {l.status !== 'CANCELLED' && date <= today ? (
                      <Link to={`/teacher/lessons/${l.id}`} className={`btn btn-sm ${due ? '' : 'btn-secondary'}`}>
                        {l._count.attendance ? 'View register' : 'Take register'}
                      </Link>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
            </div>
          )
        }
      </QueryState>
    </Card>
  );
}
