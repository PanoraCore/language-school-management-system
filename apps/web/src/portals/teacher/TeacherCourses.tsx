import { Link } from 'react-router-dom';
import { useGet } from '../../api/hooks';
import type { CourseListItem } from '../../api/types';
import { Badge, Card, EmptyState, PageHeader, QueryState, StatusBadge } from '../../components/ui/basic';
import { dayName, formatDate } from '../../lib/format';

type TeacherCourse = CourseListItem & { _count: { enrolments: number; assignments: number; resources: number } };

export function TeacherCoursesPage() {
  const courses = useGet<TeacherCourse[]>('/teacher/courses');
  return (
    <>
      <PageHeader title="My courses" subtitle="Registers, homework, materials and grades for each class" />
      <QueryState query={courses}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState>You haven't been assigned to any courses yet.</EmptyState>
          ) : (
            <div className="grid grid-3">
              {list.map((c) => (
                <Link key={c.id} to={`/teacher/courses/${c.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                  <Card>
                    <div className="row-between">
                      <strong style={{ color: 'var(--navy)', fontSize: 16 }}>{c.code}</strong>
                      <span className="row" style={{ gap: 4 }}>
                        {c.level && <Badge tone="navy">{c.level}</Badge>}
                        <StatusBadge value={c.status} />
                      </span>
                    </div>
                    <div style={{ margin: '4px 0 10px' }}>{c.name}</div>
                    <div className="small muted">
                      {formatDate(c.startDate)} – {formatDate(c.endDate)}
                    </div>
                    <div className="small muted">
                      {c.slots.map((s) => `${dayName(s.dayOfWeek, true)} ${s.startTime}`).join(' · ') || 'No schedule yet'}
                    </div>
                    <div className="row small" style={{ marginTop: 10 }}>
                      <Badge>{c._count.enrolments} students</Badge>
                      <Badge>{c._count.assignments} homework</Badge>
                      <Badge>{c._count.resources} materials</Badge>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }
      </QueryState>
    </>
  );
}
