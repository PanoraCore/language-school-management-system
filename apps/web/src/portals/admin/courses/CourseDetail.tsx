import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaEdit, FaPlus, FaTrash } from 'react-icons/fa';
import type { SlotInput } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { Clash, CourseDetail, LookupStudent, Room, Slot } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, EmptyState, Field, PageHeader, PersonName, QueryState, StatusBadge } from '../../../components/ui/basic';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { DAY_NAMES, dayName, formatDate, fullName, money } from '../../../lib/format';

export function CourseDetailPage() {
  const { id } = useParams();
  const base = `/admin/courses/${id}`;
  const course = useGet<CourseDetail>(base);
  const { can } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const [deleting, setDeleting] = useState(false);
  const remove = useSend('delete', base, {
    invalidate: ['/admin/courses'],
    onSuccess: () => {
      notify('Course deleted');
      navigate('/admin/courses');
    },
  });

  return (
    <QueryState query={course}>
      {(c) => (
        <>
          <Breadcrumb items={[{ label: 'Organisation' }, { label: 'Courses', to: '/admin/courses' }, { label: c.code }]} />
          <PageHeader
            title={c.name}
            subtitle={
              <span className="row">
                {c.code} {c.level && <Badge tone="navy">{c.level}</Badge>} <StatusBadge value={c.status} />
              </span>
            }
            actions={
              can('COURSES') && (
                <>
                  <Link to={`${base}/edit`} className="btn btn-sm">
                    <FaEdit /> Edit
                  </Link>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleting(true)}>
                    <FaTrash /> Delete
                  </button>
                </>
              )
            }
          />
          <div className="grid grid-2">
            <Card title="Overview">
              <dl className="dl">
                <dt>Dates</dt>
                <dd>
                  {formatDate(c.startDate)} – {formatDate(c.endDate)}
                </dd>
                <dt>Price</dt>
                <dd>{c.price !== null ? money(c.price) : '—'}</dd>
                <dt>Class size</dt>
                <dd>
                  {c.enrolments.filter((e) => e.status === 'ACTIVE').length} enrolled
                  {c.maxStudents ? ` of ${c.maxStudents}` : ''}
                </dd>
                <dt>Lessons</dt>
                <dd>{c._count.lessons}</dd>
                <dt>Teachers</dt>
                <dd>
                  {c.teachers.length === 0
                    ? 'None assigned'
                    : c.teachers.map((t) => (
                        <div key={t.teacher.id}>
                          <Link to={`/admin/staff/${t.teacher.id}`}>{fullName(t.teacher)}</Link>
                          {t.isLead && c.teachers.length > 1 && <Badge tone="navy">Lead</Badge>}
                        </div>
                      ))}
                </dd>
              </dl>
              {c.description && <p style={{ marginTop: 12 }}>{c.description}</p>}
            </Card>
            <SlotsCard course={c} canEdit={can('TIMETABLE')} />
            <EnrolmentsCard course={c} canEdit={can('STUDENTS')} />
          </div>
          {deleting && (
            <ConfirmDialog
              title="Delete course?"
              message="Only courses with no students, grades, homework or invoices can be deleted. Otherwise set the status to Archived."
              busy={remove.isPending}
              onCancel={() => setDeleting(false)}
              onConfirm={() =>
                remove.mutate(undefined, {
                  onError: (e) => {
                    setDeleting(false);
                    notify(errorMessage(e), 'error');
                  },
                })
              }
            />
          )}
        </>
      )}
    </QueryState>
  );
}

function SlotsCard({ course, canEdit }: { course: CourseDetail; canEdit: boolean }) {
  const [editing, setEditing] = useState<Slot | 'new' | null>(null);
  const [clashes, setClashes] = useState<Clash[]>([]);
  const notify = useToast();
  const remove = useSend<string>('delete', (slotId) => `/admin/courses/${course.id}/slots/${slotId}`, {
    invalidate: [`/admin/courses/${course.id}`, '/admin/timetable'],
  });
  return (
    <Card
      title="Weekly schedule"
      actions={
        canEdit && (
          <button type="button" className="btn btn-sm" onClick={() => setEditing('new')}>
            <FaPlus /> Add slot
          </button>
        )
      }
    >
      {clashes.length > 0 && (
        <div className="alert warning" style={{ marginBottom: 12 }} role="alert">
          <strong>Heads up — double bookings:</strong>
          <ul style={{ margin: '6px 0 0 18px' }}>
            {clashes.slice(0, 5).map((cl, i) => (
              <li key={i}>
                {cl.kind === 'ROOM' ? 'Room' : 'Teacher'} also booked for {cl.otherCourse?.code ?? 'another course'} on {formatDate(cl.date)} at{' '}
                {cl.startTime}
              </li>
            ))}
            {clashes.length > 5 && <li>…and {clashes.length - 5} more</li>}
          </ul>
        </div>
      )}
      {course.slots.length === 0 ? (
        <EmptyState>No weekly lessons yet. Add a slot to generate the lessons for the whole course.</EmptyState>
      ) : (
        <div className="list">
          {course.slots.map((s) => (
            <div key={s.id} className="list-row">
              <strong>
                {dayName(s.dayOfWeek)} {s.startTime}–{s.endTime}
              </strong>
              <span className="muted">
                {s.room?.name ?? 'No room'} · {s.teacher ? fullName(s.teacher) : 'Any course teacher'}
              </span>
              {canEdit ? (
                <button type="button" className="icon-btn" aria-label="Edit slot" onClick={() => setEditing(s)}>
                  <FaEdit />
                </button>
              ) : (
                <span />
              )}
              {canEdit ? (
                <button
                  type="button"
                  className="icon-btn danger"
                  aria-label="Remove slot"
                  onClick={() => remove.mutate(s.id, { onError: (e) => notify(errorMessage(e), 'error') })}
                >
                  <FaTrash />
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      )}
      <p className="small muted" style={{ marginTop: 10 }}>
        Lessons are generated automatically between the course dates. Holidays cancel them; lessons that already have a register are never changed.
      </p>
      {editing && (
        <SlotForm
          course={course}
          slot={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(c) => {
            setClashes(c);
            setEditing(null);
          }}
        />
      )}
    </Card>
  );
}

function SlotForm({ course, slot, onClose, onSaved }: { course: CourseDetail; slot: Slot | null; onClose: () => void; onSaved: (c: Clash[]) => void }) {
  const notify = useToast();
  const rooms = useGet<Room[]>('/admin/lookup/rooms');
  const [form, setForm] = useState<SlotInput>({
    dayOfWeek: slot?.dayOfWeek ?? 1,
    startTime: slot?.startTime ?? '09:00',
    endTime: slot?.endTime ?? '11:00',
    roomId: slot?.roomId ?? null,
    teacherId: slot?.teacherId ?? null,
  });
  const save = useSend<SlotInput, { clashes: Clash[]; generated: { created: number; updated: number; removed: number } }>(
    slot ? 'put' : 'post',
    slot ? `/admin/courses/${course.id}/slots/${slot.id}` : `/admin/courses/${course.id}/slots`,
    {
      invalidate: [`/admin/courses/${course.id}`, '/admin/timetable', '/admin/courses'],
      onSuccess: (r) => {
        const g = r.generated;
        notify(`Schedule saved · ${g.created} lessons added, ${g.updated} updated, ${g.removed} removed`);
        onSaved(r.clashes);
      },
    },
  );
  const set = <K extends keyof SlotInput>(k: K, v: SlotInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Modal
      title={slot ? 'Edit weekly slot' : 'Add weekly slot'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            disabled={save.isPending || form.endTime <= form.startTime}
            onClick={() => save.mutate(form, { onError: (e) => notify(errorMessage(e), 'error') })}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Day" htmlFor="slot-day" className="full">
          <select id="slot-day" className="select" value={form.dayOfWeek} onChange={(e) => set('dayOfWeek', Number(e.target.value))}>
            {DAY_NAMES.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start" htmlFor="slot-start">
          <input id="slot-start" type="time" className="input" value={form.startTime} onChange={(e) => set('startTime', e.target.value)} />
        </Field>
        <Field label="End" htmlFor="slot-end" error={form.endTime <= form.startTime ? 'Must be after the start' : undefined}>
          <input id="slot-end" type="time" className="input" value={form.endTime} onChange={(e) => set('endTime', e.target.value)} />
        </Field>
        <Field label="Room" htmlFor="slot-room">
          <select id="slot-room" className="select" value={form.roomId ?? ''} onChange={(e) => set('roomId', e.target.value || null)}>
            <option value="">No room</option>
            {rooms.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.capacity ? ` (${r.capacity})` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Teacher" htmlFor="slot-teacher">
          <select id="slot-teacher" className="select" value={form.teacherId ?? ''} onChange={(e) => set('teacherId', e.target.value || null)}>
            <option value="">Any course teacher</option>
            {course.teachers.map((t) => (
              <option key={t.teacher.id} value={t.teacher.id}>
                {fullName(t.teacher)}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
}

function EnrolmentsCard({ course, canEdit }: { course: CourseDetail; canEdit: boolean }) {
  const notify = useToast();
  const students = useGet<LookupStudent[]>(canEdit ? '/admin/lookup/students' : null);
  const [studentId, setStudentId] = useState('');
  const [showAll, setShowAll] = useState(false);
  const enrol = useSend<{ studentId: string }>('post', `/admin/courses/${course.id}/enrolments`, {
    invalidate: [`/admin/courses/${course.id}`, '/admin/courses', '/admin/students'],
    onSuccess: () => {
      setStudentId('');
      notify('Student enrolled');
    },
  });
  const setStatus = useSend<{ studentId: string; status: string }>('patch', (v) => `/admin/courses/${course.id}/enrolments/${v.studentId}`, {
    invalidate: [`/admin/courses/${course.id}`, '/admin/courses', '/admin/students'],
    body: (v) => ({ status: v.status }),
  });
  const active = course.enrolments.filter((e) => e.status === 'ACTIVE');
  const shown = showAll ? course.enrolments : active;
  const enrolled = new Set(active.map((e) => e.studentId));
  const full = !!course.maxStudents && active.length >= course.maxStudents;

  return (
    <Card
      title={`Students (${active.length}${course.maxStudents ? ` / ${course.maxStudents}` : ''})`}
      className="span-2"
      actions={
        canEdit && (
          <div className="row">
            <select className="select" style={{ width: 280 }} aria-label="Student to enrol" value={studentId} onChange={(e) => setStudentId(e.target.value)} disabled={full}>
              <option value="">{full ? 'Course is full' : 'Choose a student…'}</option>
              {students.data
                ?.filter((s) => !enrolled.has(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {fullName(s)} ({s.studentProfile?.studentNumber})
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!studentId || enrol.isPending}
              onClick={() => enrol.mutate({ studentId }, { onError: (e) => notify(errorMessage(e), 'error') })}
            >
              Enrol
            </button>
          </div>
        )
      }
    >
      {shown.length === 0 ? (
        <EmptyState>No students enrolled yet</EmptyState>
      ) : (
        <div className="list">
          {shown.map((e) => (
            <div key={e.id} className="list-row">
              <Link to={`/admin/students/${e.studentId}`}>
                <PersonName user={e.student} sub={e.student.studentProfile?.studentNumber} />
              </Link>
              <span className="muted small">Enrolled {formatDate(e.enrolledAt)}</span>
              <StatusBadge value={e.status} />
              {canEdit && e.status === 'ACTIVE' ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStatus.mutate({ studentId: e.studentId, status: 'WITHDRAWN' })}>
                  Withdraw
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      )}
      {course.enrolments.length > active.length && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Hide' : 'Show'} withdrawn / completed ({course.enrolments.length - active.length})
        </button>
      )}
    </Card>
  );
}
