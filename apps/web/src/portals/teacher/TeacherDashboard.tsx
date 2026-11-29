import { Link } from 'react-router-dom';
import { FaBook, FaClipboardCheck, FaComments, FaEdit } from 'react-icons/fa';
import { useGet } from '../../api/hooks';
import type { TeacherDashboard } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Badge, Card, EmptyState, PersonName, QueryState, StatCard, StatusBadge } from '../../components/ui/basic';
import { formatDate, formatDateTime, formatTime, fullName } from '../../lib/format';

export function TeacherDashboardPage() {
  const { user } = useAuth();
  const dashboard = useGet<TeacherDashboard>('/teacher/dashboard');
  return (
    <QueryState query={dashboard}>
      {(d) => (
        <div className="stack">
          <div>
            <h1 style={{ fontSize: 22, color: 'var(--navy)' }}>Good {new Date().getHours() < 12 ? 'morning' : 'afternoon'}, {user?.firstName}</h1>
            <p className="muted">{formatDate(new Date().toISOString(), { weekday: true })}</p>
          </div>
          <div className="grid grid-4">
            <StatCard label="My courses" value={d.courses.length} icon={<FaBook />} />
            <StatCard label="Registers to take" value={d.awaitingRegister.length} icon={<FaClipboardCheck />} />
            <StatCard label="Homework to mark" value={d.submissionsToMark.count} icon={<FaEdit />} />
            <StatCard label="Unread messages" value={d.unreadMessages} icon={<FaComments />} hint={<Link to="/teacher/messages">Open messages</Link>} />
          </div>
          <div className="grid grid-dashboard">
            <div className="stack">
              <Card title="Today's lessons" footer={<Link to="/teacher/timetable">Full timetable</Link>}>
                {d.lessonsToday.length === 0 ? (
                  <EmptyState>No lessons today</EmptyState>
                ) : (
                  <div className="list">
                    {d.lessonsToday.map((l) => (
                      <div key={l.id} className="list-row">
                        <strong>
                          {l.startTime}–{l.endTime} · {l.course.code}
                        </strong>
                        <span className="muted">
                          {l.course.name} · {l.room?.name ?? 'No room'}
                        </span>
                        <StatusBadge value={l.status} />
                        {l.status !== 'CANCELLED' ? (
                          <Link to={`/teacher/lessons/${l.id}`} className="btn btn-sm">
                            Register
                          </Link>
                        ) : (
                          <span />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="Registers still to take">
                {d.awaitingRegister.length === 0 ? (
                  <EmptyState>All registers are up to date</EmptyState>
                ) : (
                  <div className="list">
                    {d.awaitingRegister.map((l) => (
                      <div key={l.id} className="list-row">
                        <strong>{l.course.code}</strong>
                        <span className="muted">
                          {formatDate(l.date, { weekday: true })} {l.startTime}
                        </span>
                        <span className="muted">{l.room?.name ?? ''}</span>
                        <Link to={`/teacher/lessons/${l.id}`} className="btn btn-sm">
                          Take register
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="Homework to mark">
                {d.submissionsToMark.items.length === 0 ? (
                  <EmptyState>Nothing waiting</EmptyState>
                ) : (
                  <div className="list">
                    {d.submissionsToMark.items.map((s) => (
                      <div key={s.id} className="list-row">
                        <PersonName user={s.student} />
                        <span className="muted">
                          {s.assignment.course.code} · {s.assignment.title}
                        </span>
                        <span className="small muted nowrap">
                          {formatDateTime(s.submittedAt)} {s.isLate && <Badge tone="warning">Late</Badge>}
                        </span>
                        <Link to={`/teacher/assignments/${s.assignment.id}`} className="btn btn-sm">
                          Mark
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <div className="stack">
              <Card title="My courses">
                <div className="list">
                  {d.courses.map((c) => (
                    <Link key={c.id} to={`/teacher/courses/${c.id}`} className="list-row" style={{ gridTemplateColumns: '1fr auto' }}>
                      <span>
                        <strong>{c.code}</strong> {c.name}
                      </span>
                      <span className="small muted">{c._count.enrolments} students</span>
                    </Link>
                  ))}
                  {d.courses.length === 0 && <EmptyState>No courses assigned yet</EmptyState>}
                </div>
              </Card>
              <Card title="Upcoming meetings">
                {d.upcomingMeetings.length === 0 ? (
                  <EmptyState>No meetings this week</EmptyState>
                ) : (
                  <div className="list">
                    {d.upcomingMeetings.map((m) => (
                      <div key={m.id} className="list-row" style={{ gridTemplateColumns: '1fr' }}>
                        <strong>{m.title}</strong>
                        <span className="small muted">
                          {formatDate(m.startAt, { weekday: true })} {formatTime(m.startAt)} · {m.room?.name ?? m.location ?? ''} · {fullName(m.organizer)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card title="My tasks" footer={<Link to="/teacher/tasks">All tasks</Link>}>
                {d.tasks.length === 0 ? (
                  <EmptyState>No open tasks</EmptyState>
                ) : (
                  <div className="list">
                    {d.tasks.map((t) => (
                      <div key={t.id} className="list-row" style={{ gridTemplateColumns: '1fr auto' }}>
                        <span>
                          <strong>{t.title}</strong>
                          <span className="small muted"> · due {formatDate(t.dueDate)}</span>
                        </span>
                        <StatusBadge value={t.status} />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </QueryState>
  );
}
