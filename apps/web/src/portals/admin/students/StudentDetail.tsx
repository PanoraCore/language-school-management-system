import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaEdit, FaEnvelope, FaUserSlash } from 'react-icons/fa';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { Invoice, LookupCourse, Paginated, StudentAttendance, StudentCourseGrades, StudentDetail } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Avatar, Badge, Card, EmptyState, PageHeader, QueryState, StatusBadge, Tabs } from '../../../components/ui/basic';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { formatDate, fullName, money } from '../../../lib/format';
import { AttendanceSummary } from '../../shared/AttendanceSummary';
import { GradesByCourse } from '../../shared/GradesByCourse';
import { PersonDocuments, ProfilePhotoButton } from '../people/PersonFiles';

type Tab = 'profile' | 'courses' | 'attendance' | 'grades' | 'documents' | 'finance';

export function StudentDetailPage() {
  const { id } = useParams();
  const base = `/admin/students/${id}`;
  const student = useGet<StudentDetail>(base);
  const [tab, setTab] = useState<Tab>('profile');
  const [confirm, setConfirm] = useState(false);
  const navigate = useNavigate();
  const notify = useToast();
  const { can } = useAuth();
  const deactivate = useSend('delete', base, {
    invalidate: ['/admin/students'],
    onSuccess: () => {
      notify('Student deactivated');
      navigate('/admin/students');
    },
  });

  return (
    <QueryState query={student}>
      {(s) => (
        <>
          <Breadcrumb items={[{ label: 'Student', to: '/admin/students' }, { label: fullName(s) }]} />
          <PageHeader
            title={
              <span className="row">
                <Avatar user={s} size={48} /> {fullName(s)} {!s.isActive && <Badge tone="danger">Inactive</Badge>}
              </span>
            }
            subtitle={`${s.studentProfile?.studentNumber ?? ''} · ${s.email}`}
            actions={
              <>
                <ProfilePhotoButton base={base} />
                <Link to={`/admin/messages`} className="btn btn-secondary btn-sm">
                  <FaEnvelope /> Message
                </Link>
                <Link to={`${base}/edit`} className="btn btn-sm">
                  <FaEdit /> Edit
                </Link>
                {s.isActive && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm(true)}>
                    <FaUserSlash /> Deactivate
                  </button>
                )}
              </>
            }
          />
          <Tabs<Tab>
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'profile', label: 'Profile' },
              { id: 'courses', label: `Courses (${s.enrolments.length})` },
              { id: 'attendance', label: 'Attendance' },
              { id: 'grades', label: 'Grades' },
              { id: 'documents', label: `Documents (${s.documents.length})` },
              ...(can('FINANCE') ? [{ id: 'finance' as const, label: 'Invoices' }] : []),
            ]}
          />
          {tab === 'profile' && <ProfileTab s={s} />}
          {tab === 'courses' && <CoursesTab s={s} />}
          {tab === 'attendance' && <AttendanceTab id={s.id} />}
          {tab === 'grades' && <GradesTab id={s.id} />}
          {tab === 'documents' && (
            <Card>
              <PersonDocuments base={base} documents={s.documents} />
            </Card>
          )}
          {tab === 'finance' && <InvoicesTab id={s.id} />}
          {confirm && (
            <ConfirmDialog
              title="Deactivate student?"
              message="They will no longer be able to sign in. Their records are kept and they can be re-activated from the edit page."
              confirmLabel="Deactivate"
              busy={deactivate.isPending}
              onCancel={() => setConfirm(false)}
              onConfirm={() => deactivate.mutate(undefined, { onError: (e) => notify(errorMessage(e), 'error') })}
            />
          )}
        </>
      )}
    </QueryState>
  );
}

function ProfileTab({ s }: { s: StudentDetail }) {
  const p = s.studentProfile;
  const yes = (b?: boolean) => (b ? <Badge tone="success">Yes</Badge> : <Badge>No</Badge>);
  return (
    <div className="grid grid-2">
      <Card title="Personal">
        <dl className="dl">
          <dt>Phone</dt>
          <dd>{s.phone ?? '—'}</dd>
          <dt>Date of birth</dt>
          <dd>{formatDate(p?.dateOfBirth)}</dd>
          <dt>Nationality</dt>
          <dd>{p?.nationality ?? '—'}</dd>
          <dt>First language</dt>
          <dd>{p?.firstLanguage ?? '—'}</dd>
          <dt>Level</dt>
          <dd>{p?.cefrLevel ?? 'Not assessed'}</dd>
          <dt>Address</dt>
          <dd>{[p?.street, p?.city, p?.postcode, p?.country].filter(Boolean).join(', ') || '—'}</dd>
          <dt>Registered</dt>
          <dd>{formatDate(s.createdAt)}</dd>
          <dt>Last sign-in</dt>
          <dd>{s.lastLoginAt ? formatDate(s.lastLoginAt) : 'Never'}</dd>
        </dl>
      </Card>
      <div className="stack">
        <Card title="Emergency contact">
          <dl className="dl">
            <dt>Name</dt>
            <dd>
              {p?.emergencyName ?? '—'} {p?.emergencyRelationship && <span className="muted">({p.emergencyRelationship})</span>}
            </dd>
            <dt>Phone</dt>
            <dd>{p?.emergencyPhone ?? '—'}</dd>
            <dt>Email</dt>
            <dd>{p?.emergencyEmail ?? '—'}</dd>
          </dl>
        </Card>
        <Card title="Medical">
          <dl className="dl">
            <dt>Conditions</dt>
            <dd>{p?.medicalConditions ?? '—'}</dd>
            <dt>Allergies</dt>
            <dd>{p?.allergies ? <Badge tone="danger">{p.allergies}</Badge> : '—'}</dd>
            <dt>Medications</dt>
            <dd>{p?.medications ?? '—'}</dd>
            <dt>Notes</dt>
            <dd>{p?.medicalNotes ?? '—'}</dd>
          </dl>
        </Card>
        <Card title="Permissions">
          <dl className="dl">
            <dt>Photographs</dt>
            <dd>{yes(p?.photoConsent)}</dd>
            <dt>Media</dt>
            <dd>{yes(p?.mediaConsent)}</dd>
            <dt>Data processing</dt>
            <dd>{yes(p?.dataProcessingConsent)}</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}

function CoursesTab({ s }: { s: StudentDetail }) {
  const notify = useToast();
  const courses = useGet<LookupCourse[]>('/admin/lookup/courses');
  const [courseId, setCourseId] = useState('');
  const enrol = useSend<{ courseId: string }>('post', (v) => `/admin/courses/${v.courseId}/enrolments`, {
    invalidate: [`/admin/students/${s.id}`, '/admin/courses'],
    body: () => ({ studentId: s.id }),
    onSuccess: () => {
      setCourseId('');
      notify('Enrolled');
    },
  });
  const setStatus = useSend<{ courseId: string; status: string }>('patch', (v) => `/admin/courses/${v.courseId}/enrolments/${s.id}`, {
    invalidate: [`/admin/students/${s.id}`, '/admin/courses'],
    body: (v) => ({ status: v.status }),
  });
  const enrolledIds = new Set(s.enrolments.filter((e) => e.status === 'ACTIVE').map((e) => e.course.id));

  return (
    <Card
      title="Enrolments"
      actions={
        <div className="row">
          <select className="select" style={{ width: 260 }} aria-label="Course to enrol on" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">Choose a course…</option>
            {courses.data
              ?.filter((c) => !enrolledIds.has(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!courseId || enrol.isPending}
            onClick={() => enrol.mutate({ courseId }, { onError: (e) => notify(errorMessage(e), 'error') })}
          >
            Enrol
          </button>
        </div>
      }
    >
      {s.enrolments.length === 0 ? (
        <EmptyState>Not enrolled on any course yet</EmptyState>
      ) : (
        <div className="list">
          {s.enrolments.map((e) => (
            <div key={e.id} className="list-row">
              <Link to={`/admin/courses/${e.course.id}`}>
                <strong>{e.course.code}</strong> — {e.course.name}
              </Link>
              <span className="muted">
                {formatDate(e.course.startDate)} – {formatDate(e.course.endDate)} ·{' '}
                {e.course.teachers.map((t) => fullName(t.teacher)).join(', ') || 'No teacher'}
              </span>
              <StatusBadge value={e.status} />
              {e.status === 'ACTIVE' ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStatus.mutate({ courseId: e.course.id, status: 'WITHDRAWN' })}>
                  Withdraw
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    setStatus.mutate({ courseId: e.course.id, status: 'ACTIVE' }, { onError: (err) => notify(errorMessage(err), 'error') })
                  }
                >
                  Re-enrol
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {s.placements.length > 0 && (
        <>
          <h3 className="card-title" style={{ margin: '18px 0 8px' }}>
            Accommodation
          </h3>
          <div className="list">
            {s.placements.map((p) => (
              <div key={p.id} className="list-row">
                <Link to={`/admin/accommodation/${p.accommodation.id}`}>{p.accommodation.propertyName}</Link>
                <span className="muted">
                  {formatDate(p.startDate)} – {formatDate(p.endDate)}
                </span>
                <StatusBadge value={p.status} />
                <span />
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function AttendanceTab({ id }: { id: string }) {
  const data = useGet<StudentAttendance>(`/admin/students/${id}/attendance`);
  return <QueryState query={data}>{(a) => <AttendanceSummary data={a} />}</QueryState>;
}

function GradesTab({ id }: { id: string }) {
  const data = useGet<StudentCourseGrades[]>(`/admin/students/${id}/grades`);
  return <QueryState query={data}>{(g) => <GradesByCourse courses={g} showUnpublished />}</QueryState>;
}

function InvoicesTab({ id }: { id: string }) {
  const data = useGet<Paginated<Invoice>>('/admin/finance/invoices', { studentId: id, pageSize: 100, sort: 'issueDate', order: 'desc' });
  return (
    <Card title="Invoices" actions={<Link to={`/admin/finance/invoices?student=${id}`}>Open in finance</Link>}>
      <QueryState query={data}>
        {(p) =>
          p.items.length === 0 ? (
            <EmptyState>No invoices</EmptyState>
          ) : (
            <div className="list">
              {p.items.map((inv) => (
                <div key={inv.id} className="list-row">
                  <strong>{inv.number}</strong>
                  <span className="muted">
                    Issued {formatDate(inv.issueDate)} · due {formatDate(inv.dueDate)}
                  </span>
                  <span className="num">
                    {money(inv.total)} {inv.balance > 0 && <span className="small muted">({money(inv.balance)} due)</span>}
                  </span>
                  <StatusBadge value={inv.status} />
                </div>
              ))}
            </div>
          )
        }
      </QueryState>
      <p className="small muted" style={{ marginTop: 10 }}>
        Balance across all invoices: {money(data.data?.items.reduce((s, i) => s + i.balance, 0) ?? 0)}
      </p>
    </Card>
  );
}
