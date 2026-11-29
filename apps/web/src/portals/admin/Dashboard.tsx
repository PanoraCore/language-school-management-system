import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaBook, FaCalendarDay, FaClock, FaMapMarkerAlt, FaUserGraduate, FaUserTie } from 'react-icons/fa';
import { useGet } from '../../api/hooks';
import type { AdminDashboard } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Card, EmptyState, PersonName, QueryState, StatCard, StatusBadge } from '../../components/ui/basic';
import { DonutStat } from '../../components/ui/charts';
import { MiniCalendar } from '../../components/ui/MiniCalendar';
import { enumLabel, formatDate, formatTime, fullName, money, percent, todayIso } from '../../lib/format';

const londonDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(iso));

export function AdminDashboardPage() {
  const { user, can } = useAuth();
  const dashboard = useGet<AdminDashboard>('/admin/dashboard');
  const [day, setDay] = useState(todayIso());

  return (
    <>
      <Breadcrumb items={[{ label: 'Dashboard' }]} />
      <QueryState query={dashboard}>
        {(d) => (
          <div className="stack">
            <div>
              <h1 style={{ fontSize: 22, color: 'var(--navy)' }}>Hello, {user?.firstName}</h1>
              <p className="muted">Here's what's happening at school today.</p>
            </div>
            <div className="grid grid-4">
              <StatCard label="Active students" value={d.counts.students} icon={<FaUserGraduate />} />
              <StatCard label="Staff" value={d.counts.employees} icon={<FaUserTie />} />
              <StatCard label="Active courses" value={d.counts.activeCourses} icon={<FaBook />} />
              <StatCard label="Lessons today" value={d.counts.lessonsToday} icon={<FaCalendarDay />} />
            </div>

            <div className="grid grid-dashboard">
              <div className="stack">
                <div className="grid grid-2">
                  <Card title="Finance · this month">
                    {d.finance ? (
                      <DonutStat
                        label="Money received versus outstanding"
                        center={money(d.finance.received)}
                        caption={`Outstanding ${money(d.finance.outstanding)}${d.finance.overdue ? ` · overdue ${money(d.finance.overdue)}` : ''}`}
                        parts={[
                          { name: 'Received', value: d.finance.received, color: 'var(--navy)' },
                          { name: 'Outstanding', value: d.finance.outstanding, color: '#C5CBD8' },
                        ]}
                      />
                    ) : (
                      <EmptyState>Finance figures are visible to finance staff.</EmptyState>
                    )}
                  </Card>
                  <Card title="Attendance · last 30 days">
                    <DonutStat
                      label="Student attendance rate"
                      center={percent(d.attendance.rate)}
                      caption={`${d.attendance.marked} register marks`}
                      parts={[
                        { name: 'Attended', value: d.attendance.counts.PRESENT + d.attendance.counts.LATE, color: 'var(--navy)' },
                        { name: 'Absent', value: d.attendance.counts.ABSENT, color: '#C5CBD8' },
                      ]}
                    />
                  </Card>
                </div>

                <Card title="Things to do" footer={<Link to="/admin/tasks">See the full list</Link>}>
                  {d.tasks.length === 0 ? (
                    <EmptyState>Nothing outstanding.</EmptyState>
                  ) : (
                    <div className="list">
                      {d.tasks.map((t) => (
                        <div key={t.id} className="list-row">
                          <strong>{t.title}</strong>
                          <span className="muted">{t.assignee.id === user?.id ? `From ${fullName(t.createdBy)}` : `To ${fullName(t.assignee)}`}</span>
                          <span className="muted nowrap">{formatDate(t.dueDate)}</span>
                          <StatusBadge value={t.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card title="Staff absence" footer={can('MEETINGS_TASKS') && <Link to="/admin/leave">See all leave</Link>}>
                  {d.staffAbsence.length === 0 ? (
                    <EmptyState>No one is away in the next 30 days.</EmptyState>
                  ) : (
                    <div className="list">
                      {d.staffAbsence.map((l) => (
                        <div key={l.id} className="list-row">
                          <PersonName user={l.employee} />
                          <span className="muted">{l.employee.employeeProfile?.department ?? l.employee.employeeProfile?.jobTitle ?? ''}</span>
                          <span className="muted small nowrap">
                            {formatDate(l.startDate)} – {formatDate(l.endDate)}
                          </span>
                          <StatusBadge value={l.status === 'APPROVED' ? 'ACTIVE' : 'PENDING'} label={enumLabel(l.type)} />
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <CalendarCard dashboard={d} day={day} onDay={setDay} canManage={can('TIMETABLE')} />
            </div>
          </div>
        )}
      </QueryState>
    </>
  );
}

function CalendarCard({
  dashboard,
  day,
  onDay,
  canManage,
}: {
  dashboard: AdminDashboard;
  day: string;
  onDay: (d: string) => void;
  canManage: boolean;
}) {
  const marked = useMemo(
    () => new Set([...dashboard.upcomingEvents.map((e) => londonDay(e.startAt)), ...dashboard.upcomingMeetings.map((m) => londonDay(m.startAt))]),
    [dashboard],
  );
  const events = dashboard.upcomingEvents.filter((e) => londonDay(e.startAt) === day);
  const meetings = dashboard.upcomingMeetings.filter((m) => londonDay(m.startAt) === day);
  return (
    <Card title="Calendar" footer={canManage && <Link to="/admin/calendar">+ Add new event</Link>}>
      <MiniCalendar markedDates={marked} selected={day} onSelect={onDay} />
      <div className="stack" style={{ gap: 10, marginTop: 14 }}>
        {events.length === 0 && meetings.length === 0 && <p className="small muted">Nothing on {formatDate(day)}.</p>}
        {meetings.map((m) => (
          <div key={m.id} className="card" style={{ padding: 12, borderColor: 'var(--navy)' }}>
            <strong>{m.title}</strong>
            <div className="small muted row" style={{ marginTop: 6 }}>
              <span className="row" style={{ gap: 4 }}>
                <FaMapMarkerAlt /> {m.room?.name ?? m.location ?? 'TBC'}
              </span>
              <span className="row" style={{ gap: 4 }}>
                <FaClock /> {formatTime(m.startAt)}–{formatTime(m.endAt)}
              </span>
            </div>
          </div>
        ))}
        {events.map((e) => (
          <div key={e.id} className="card" style={{ padding: 12, borderLeft: `4px solid ${e.color}` }}>
            <strong>{e.title}</strong>
            <div className="small muted">
              {e.allDay ? 'All day' : formatTime(e.startAt)} {e.location && `· ${e.location}`}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
