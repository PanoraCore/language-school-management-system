import { Link, useParams } from 'react-router-dom';
import { FaBook, FaCalendarCheck, FaClipboardList, FaComments, FaExternalLinkAlt, FaGraduationCap } from 'react-icons/fa';
import { EXAM_TYPES } from '@lsms/shared';
import { useGet } from '../../api/hooks';
import type {
  CourseRef,
  Enrolment,
  ImportantDate,
  Resource,
  StudentAssignment,
  StudentAttendance,
  StudentCourseGrades,
  StudentDashboard,
  UserRef,
} from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Badge, Card, EmptyState, PageHeader, QueryState, StatCard, StatusBadge, type Tone } from '../../components/ui/basic';
import { FileLink } from '../../components/ui/files';
import { addDays, dayName, enumLabel, formatDate, formatDateTime, fullName, percent, todayIso } from '../../lib/format';
import { AttendanceSummary } from '../shared/AttendanceSummary';
import { GradesByCourse } from '../shared/GradesByCourse';

// ─── Dashboard ────────────────────────────────────────────────────────────────

export function StudentDashboardPage() {
  const { user } = useAuth();
  const d = useGet<StudentDashboard>('/student/dashboard');
  return (
    <QueryState query={d}>
      {(data) => (
        <div className="stack">
          <div>
            <h1 style={{ fontSize: 22, color: 'var(--navy)' }}>Hi {user?.firstName} 👋</h1>
            <p className="muted">Here's your week at a glance.</p>
          </div>
          <div className="grid grid-4">
            <StatCard label="Attendance" value={percent(data.attendance.rate)} icon={<FaCalendarCheck />} />
            <StatCard label="Homework to do" value={data.homeworkDue.length} icon={<FaClipboardList />} />
            <StatCard
              label="Course average"
              value={percent(data.courseAverages.find((c) => c.average !== null)?.average ?? null)}
              icon={<FaGraduationCap />}
              hint={data.courseAverages.length > 1 ? `${data.courseAverages.length} courses` : undefined}
            />
            <StatCard label="Unread messages" value={data.unreadMessages} icon={<FaComments />} hint={<Link to="/student/messages">Open messages</Link>} />
          </div>
          <div className="grid grid-dashboard">
            <div className="stack">
              <Card title="Next lessons" footer={<Link to="/student/timetable">Full timetable</Link>}>
                {data.nextLessons.length === 0 ? (
                  <EmptyState>No lessons in the next 7 days</EmptyState>
                ) : (
                  <div className="list">
                    {data.nextLessons.map((l) => (
                      <div key={l.id} className="list-row">
                        <strong>
                          {formatDate(l.date, { weekday: true })} · {l.startTime}–{l.endTime}
                        </strong>
                        <span className="muted">
                          {l.course.name} · {l.room?.name ?? 'Room TBC'}
                        </span>
                        <span className="small muted">{l.teacher ? fullName(l.teacher) : ''}</span>
                        {l.status === 'CANCELLED' ? <StatusBadge value="CANCELLED" /> : <span />}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card title="Homework" footer={<Link to="/student/homework">All homework</Link>}>
                {data.homeworkDue.length === 0 ? (
                  <EmptyState>You're all caught up</EmptyState>
                ) : (
                  <div className="list">
                    {data.homeworkDue.map((h) => (
                      <Link key={h.id} to={`/student/homework/${h.id}`} className="list-row" style={{ color: 'inherit' }}>
                        <strong>{h.title}</strong>
                        <span className="muted">{h.course.code}</span>
                        <span className="small nowrap">Due {formatDateTime(h.dueAt)}</span>
                        {h.overdue ? <Badge tone="danger">Overdue</Badge> : <Badge tone="info">To do</Badge>}
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
              <Card title="Recent grades" footer={<Link to="/student/grades">All grades</Link>}>
                {data.recentGrades.length === 0 ? (
                  <EmptyState>No results published yet</EmptyState>
                ) : (
                  <div className="list">
                    {data.recentGrades.map((g) => (
                      <div key={g.assessment.id} className="list-row">
                        <strong>{g.assessment.title}</strong>
                        <span className="muted">{g.course.code}</span>
                        <span className="nowrap">
                          <strong>{g.assessment.grade.score}</strong> / {g.assessment.maxScore}
                        </span>
                        {g.assessment.grade.cefrLevel ? <Badge tone="navy">{g.assessment.grade.cefrLevel}</Badge> : <span />}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
            <Card title="Important dates" footer={<Link to="/student/dates">See all dates</Link>}>
              <DateList dates={data.importantDates} />
            </Card>
          </div>
        </div>
      )}
    </QueryState>
  );
}

const DATE_TONES: Record<ImportantDate['type'], Tone> = {
  EXAM: 'danger',
  ASSESSMENT: 'warning',
  HOMEWORK: 'info',
  COURSE_START: 'success',
  COURSE_END: 'navy',
  HOLIDAY: 'neutral',
  EVENT: 'neutral',
};

function DateList({ dates }: { dates: ImportantDate[] }) {
  if (dates.length === 0) return <EmptyState>Nothing coming up</EmptyState>;
  return (
    <div className="list">
      {dates.map((d) => (
        <div key={`${d.type}-${d.id}`} className="list-row" style={{ gridTemplateColumns: '92px minmax(0,1fr) auto' }}>
          <strong className="small">{formatDate(d.date, { weekday: true }).replace(/ \d{4}$/, '')}</strong>
          <span>
            {d.title}
            {d.course && <span className="small muted"> · {d.course.code}</span>}
          </span>
          <Badge tone={DATE_TONES[d.type]}>{d.type === 'COURSE_START' ? 'Starts' : d.type === 'COURSE_END' ? 'Ends' : enumLabel(d.type)}</Badge>
        </div>
      ))}
    </div>
  );
}

export function ImportantDatesPage() {
  const from = addDays(todayIso(), -7);
  const dates = useGet<ImportantDate[]>('/student/important-dates', { from, to: addDays(todayIso(), 180) });
  return (
    <>
      <PageHeader title="Important dates" subtitle="Exams, deadlines, course dates and school closures" />
      <Card>
        <QueryState query={dates}>{(d) => <DateList dates={d} />}</QueryState>
      </Card>
    </>
  );
}

// ─── Courses ──────────────────────────────────────────────────────────────────

type MyEnrolment = Enrolment & {
  course: CourseRef & {
    description: string | null;
    startDate: string;
    endDate: string;
    status: string;
    teachers: { isLead: boolean; teacher: UserRef }[];
    slots: { dayOfWeek: number; startTime: string; endTime: string; room: { name: string } | null }[];
  };
};

export function StudentCoursesPage() {
  const courses = useGet<MyEnrolment[]>('/student/courses');
  return (
    <>
      <PageHeader title="My courses" />
      <QueryState query={courses}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={<FaBook />}>You're not enrolled on a course yet — the office will add you.</EmptyState>
          ) : (
            <div className="grid grid-2">
              {list.map((e) => (
                <Link key={e.id} to={`/student/courses/${e.course.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                  <Card>
                    <div className="row-between">
                      <strong style={{ color: 'var(--navy)', fontSize: 16 }}>{e.course.name}</strong>
                      <span className="row" style={{ gap: 4 }}>
                        {e.course.level && <Badge tone="navy">{e.course.level}</Badge>}
                        <StatusBadge value={e.status} />
                      </span>
                    </div>
                    <p className="small muted" style={{ margin: '6px 0' }}>
                      {formatDate(e.course.startDate)} – {formatDate(e.course.endDate)} · with {e.course.teachers.map((t) => fullName(t.teacher)).join(', ')}
                    </p>
                    <p className="small">
                      {e.course.slots.map((s) => `${dayName(s.dayOfWeek)} ${s.startTime}–${s.endTime}${s.room ? ` (${s.room.name})` : ''}`).join(' · ')}
                    </p>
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

interface StudentCourse extends CourseRef {
  description: string | null;
  startDate: string;
  endDate: string;
  teachers: { isLead: boolean; teacher: UserRef }[];
  slots: { dayOfWeek: number; startTime: string; endTime: string; room: { name: string } | null }[];
  assessments: { id: string; title: string; type: string; date: string }[];
}

export function StudentCoursePage() {
  const { courseId } = useParams();
  const course = useGet<StudentCourse>(`/student/courses/${courseId}`);
  const resources = useGet<Resource[]>(`/student/courses/${courseId}/resources`);
  const homework = useGet<StudentAssignment[]>('/student/assignments');
  return (
    <QueryState query={course}>
      {(c) => (
        <>
          <Breadcrumb items={[{ label: 'My Courses', to: '/student/courses' }, { label: c.name }]} />
          <PageHeader title={c.name} subtitle={`${c.code} · ${formatDate(c.startDate)} – ${formatDate(c.endDate)}`} />
          <div className="grid grid-dashboard">
            <div className="stack">
              <Card title="Course materials">
                <QueryState query={resources}>
                  {(list) =>
                    list.length === 0 ? (
                      <EmptyState>Your teacher hasn't shared anything yet</EmptyState>
                    ) : (
                      <div className="list">
                        {list.map((r) => (
                          <div key={r.id} className="list-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
                            <span>
                              <strong style={{ display: 'block' }}>{r.title}</strong>
                              {r.description && <span className="small muted">{r.description}</span>}
                            </span>
                            {r.file ? (
                              <FileLink file={r.file} />
                            ) : (
                              <a className="btn btn-ghost btn-sm" href={r.url ?? '#'} target="_blank" rel="noopener noreferrer">
                                <FaExternalLinkAlt /> Open
                              </a>
                            )}
                            <span className="small muted">{formatDate(r.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    )
                  }
                </QueryState>
              </Card>
              <Card title="Homework">
                <HomeworkList items={homework.data?.filter((h) => h.courseId === c.id) ?? []} />
              </Card>
            </div>
            <div className="stack">
              <Card title="About">
                {c.description && <p style={{ marginBottom: 10 }}>{c.description}</p>}
                <dl className="dl" style={{ gridTemplateColumns: '90px 1fr' }}>
                  <dt>Teachers</dt>
                  <dd>{c.teachers.map((t) => fullName(t.teacher)).join(', ')}</dd>
                  <dt>When</dt>
                  <dd>
                    {c.slots.map((s) => (
                      <div key={`${s.dayOfWeek}${s.startTime}`}>
                        {dayName(s.dayOfWeek)} {s.startTime}–{s.endTime} {s.room && <span className="muted">({s.room.name})</span>}
                      </div>
                    ))}
                  </dd>
                </dl>
              </Card>
              <Card title="Tests and exams">
                {c.assessments.length === 0 ? (
                  <EmptyState>None scheduled</EmptyState>
                ) : (
                  <div className="list">
                    {c.assessments.map((a) => (
                      <div key={a.id} className="list-row" style={{ gridTemplateColumns: '1fr auto' }}>
                        <span>
                          <strong>{a.title}</strong> <span className="small muted">{formatDate(a.date, { weekday: true })}</span>
                        </span>
                        <Badge tone={EXAM_TYPES.includes(a.type as never) ? 'danger' : 'warning'}>{enumLabel(a.type)}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </QueryState>
  );
}

// ─── Homework, grades, attendance ─────────────────────────────────────────────

export function homeworkState(h: StudentAssignment, now = new Date()): { label: string; tone: Tone } {
  const s = h.submission;
  if (s?.status === 'RETURNED') return { label: s.score !== null && h.maxScore ? `Marked ${s.score}/${h.maxScore}` : 'Marked', tone: 'success' };
  if (s) return { label: s.isLate ? 'Submitted late' : 'Submitted', tone: s.isLate ? 'warning' : 'info' };
  if (new Date(h.dueAt) < now) return { label: h.allowLate ? 'Overdue' : 'Missed', tone: 'danger' };
  return { label: 'To do', tone: 'neutral' };
}

function HomeworkList({ items }: { items: StudentAssignment[] }) {
  if (items.length === 0) return <EmptyState>No homework</EmptyState>;
  return (
    <div className="list">
      {items.map((h) => {
        const st = homeworkState(h);
        return (
          <Link key={h.id} to={`/student/homework/${h.id}`} className="list-row" style={{ color: 'inherit' }}>
            <strong>{h.title}</strong>
            <span className="muted">{h.course.code}</span>
            <span className="small nowrap">Due {formatDateTime(h.dueAt)}</span>
            <Badge tone={st.tone}>{st.label}</Badge>
          </Link>
        );
      })}
    </div>
  );
}

export function StudentHomeworkPage() {
  const homework = useGet<StudentAssignment[]>('/student/assignments');
  return (
    <>
      <PageHeader title="Homework" subtitle="Set by your teachers — submit online before the deadline" />
      <QueryState query={homework}>
        {(list) => {
          const todo = list.filter((h) => !h.submission);
          const done = list.filter((h) => h.submission).reverse();
          return (
            <div className="stack">
              <Card title={`To do (${todo.length})`}>
                <HomeworkList items={todo} />
              </Card>
              <Card title="Submitted">
                <HomeworkList items={done} />
              </Card>
            </div>
          );
        }}
      </QueryState>
    </>
  );
}

export function StudentGradesPage() {
  const grades = useGet<StudentCourseGrades[]>('/student/grades');
  return (
    <>
      <PageHeader title="My grades" subtitle="Results appear here once your teacher publishes them" />
      <QueryState query={grades}>{(g) => <GradesByCourse courses={g} />}</QueryState>
    </>
  );
}

export function StudentAttendancePage() {
  const attendance = useGet<StudentAttendance>('/student/attendance');
  return (
    <>
      <PageHeader title="My attendance" />
      <QueryState query={attendance}>{(a) => <AttendanceSummary data={a} />}</QueryState>
    </>
  );
}
