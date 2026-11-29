import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaEdit, FaPlus, FaTrash } from 'react-icons/fa';
import { type HolidayInput, ROOM_TYPES, type RoomInput } from '@lsms/shared';
import { api, errorMessage } from '../../../api/client';
import { useGet, useInvalidate, useSend } from '../../../api/hooks';
import type { Clash, CourseDetail, Holiday, Lesson, LookupCourse, LookupEmployee, Room } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, EmptyState, Field, PageHeader, StatusBadge, Tabs } from '../../../components/ui/basic';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { toTimetableItems, WeekTimetable } from '../../../components/ui/WeekTimetable';
import { useToast } from '../../../components/Toast';
import { addDays, dayName, enumLabel, formatDate, fullName, isoDateOf, isoWeekday, startOfWeek, todayIso } from '../../../lib/format';

type Tab = 'week' | 'holidays' | 'rooms';

export function TimetablePage() {
  const [tab, setTab] = useState<Tab>('week');
  return (
    <>
      <Breadcrumb items={[{ label: 'Organisation' }, { label: 'Timetable' }]} />
      <PageHeader title="Timetable" subtitle="Lessons across the school, closures and rooms" />
      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'week', label: 'Week view' },
          { id: 'holidays', label: 'Holidays & closures' },
          { id: 'rooms', label: 'Rooms' },
        ]}
      />
      {tab === 'week' && <WeekTab />}
      {tab === 'holidays' && <HolidaysTab />}
      {tab === 'rooms' && <RoomsTab />}
    </>
  );
}

function WeekTab() {
  const [week, setWeek] = useState(startOfWeek(todayIso()));
  const [filters, setFilters] = useState({ courseId: '', teacherId: '', roomId: '' });
  const courses = useGet<LookupCourse[]>('/admin/lookup/courses');
  const teachers = useGet<LookupEmployee[]>('/admin/lookup/employees', { role: 'TEACHER' });
  const rooms = useGet<Room[]>('/admin/lookup/rooms');
  const lessons = useGet<Lesson[]>('/admin/timetable/lessons', {
    from: week,
    to: addDays(week, 6),
    includeCancelled: true,
    courseId: filters.courseId || undefined,
    teacherId: filters.teacherId || undefined,
    roomId: filters.roomId || undefined,
  });
  const [selected, setSelected] = useState<Lesson | null>(null);
  const [adding, setAdding] = useState<{ date: string; time: string } | null>(null);
  const { can } = useAuth();
  const canEdit = can('TIMETABLE');
  const weekend = lessons.data?.some((l) => [0, 6].includes(new Date(`${isoDateOf(l.date)}T00:00:00Z`).getUTCDay()));

  const select = (key: keyof typeof filters, label: string, options: { id: string; label: string }[] | undefined) => (
    <select className="select" style={{ width: 200 }} aria-label={label} value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}>
      <option value="">{label}</option>
      {options?.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );

  return (
    <Card>
      <div className="row" style={{ marginBottom: 14 }}>
        {select('courseId', 'All courses', courses.data?.map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` })))}
        {select('teacherId', 'All teachers', teachers.data?.map((t) => ({ id: t.id, label: fullName(t) })))}
        {select('roomId', 'All rooms', rooms.data?.map((r) => ({ id: r.id, label: r.name })))}
        {canEdit && (
          <button type="button" className="btn" style={{ marginLeft: 'auto' }} onClick={() => setAdding({ date: todayIso() < week ? week : todayIso(), time: '09:00' })}>
            <FaPlus /> Add lesson
          </button>
        )}
      </div>
      {canEdit && <p className="small muted" style={{ marginBottom: 10 }}>Tip: click an empty spot in the grid to add a lesson there, or click a lesson to change, cancel or delete it.</p>}
      <WeekTimetable
        weekStart={week}
        onWeekChange={setWeek}
        days={weekend ? 7 : 5}
        items={toTimetableItems(lessons.data ?? [])}
        onItemClick={(i) => setSelected(lessons.data?.find((l) => l.id === i.id) ?? null)}
        onEmptyClick={canEdit ? (date, time) => setAdding({ date, time }) : undefined}
      />
      {selected && <LessonModal lesson={selected} rooms={rooms.data ?? []} onClose={() => setSelected(null)} />}
      {adding && (
        <AddLessonModal
          courses={courses.data ?? []}
          rooms={rooms.data ?? []}
          defaults={{ ...adding, courseId: filters.courseId, roomId: filters.roomId }}
          onClose={() => setAdding(null)}
        />
      )}
    </Card>
  );
}

function LessonModal({ lesson, rooms, onClose }: { lesson: Lesson; rooms: Room[]; onClose: () => void }) {
  const { can } = useAuth();
  const notify = useToast();
  const [form, setForm] = useState({
    date: isoDateOf(lesson.date),
    startTime: lesson.startTime,
    endTime: lesson.endTime,
    roomId: lesson.room?.id ?? '',
    cancelReason: lesson.cancelReason ?? '',
  });
  const [clashes, setClashes] = useState<Clash[]>([]);
  const update = useSend<Record<string, unknown>, { clashes: Clash[] }>('patch', `/admin/timetable/lessons/${lesson.id}`, {
    invalidate: ['/admin/timetable'],
    onSuccess: (r) => {
      if (r.clashes.length) setClashes(r.clashes);
      else {
        notify('Lesson updated');
        onClose();
      }
    },
  });
  const editable = can('TIMETABLE') && lesson.status !== 'COMPLETED';
  const send = (body: Record<string, unknown>) => update.mutate(body, { onError: (e) => notify(errorMessage(e), 'error') });
  const [confirm, setConfirm] = useState<'lesson' | 'slot' | null>(null);
  const deleteLesson = useSend('delete', `/admin/timetable/lessons/${lesson.id}`, {
    invalidate: ['/admin/timetable', '/admin/courses'],
    onSuccess: () => {
      notify('Lesson deleted');
      onClose();
    },
  });
  const deleteSlot = useSend('delete', `/admin/courses/${lesson.courseId}/slots/${lesson.slotId}`, {
    invalidate: ['/admin/timetable', '/admin/courses'],
    onSuccess: () => {
      notify('Weekly slot removed — its future lessons are gone');
      onClose();
    },
  });
  const hasRegister = lesson._count.attendance > 0;

  return (
    <Modal
      title={`${lesson.course.code} · ${formatDate(lesson.date, { weekday: true })}`}
      onClose={onClose}
      footer={
        editable && (
          <>
            {lesson.slotId && (
              <button type="button" className="btn btn-ghost" onClick={() => setConfirm('slot')} title="Stop this lesson repeating every week">
                Remove weekly slot
              </button>
            )}
            {!hasRegister && (
              <button type="button" className="btn btn-ghost" onClick={() => setConfirm('lesson')}>
                <FaTrash /> Delete lesson
              </button>
            )}
            {lesson.status === 'CANCELLED' ? (
              <button type="button" className="btn btn-secondary" onClick={() => send({ status: 'SCHEDULED' })}>
                Restore lesson
              </button>
            ) : (
              <button type="button" className="btn btn-danger" onClick={() => send({ status: 'CANCELLED', cancelReason: form.cancelReason || 'Cancelled' })}>
                Cancel lesson
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => send({ date: form.date, startTime: form.startTime, endTime: form.endTime, roomId: form.roomId || null })}
            >
              Save changes
            </button>
          </>
        )
      }
    >
      <div className="stack">
        <div className="row">
          <StatusBadge value={lesson.status} />
          <Link to={`/admin/courses/${lesson.courseId}`}>{lesson.course.name}</Link>
        </div>
        <dl className="dl">
          <dt>Teacher</dt>
          <dd>{lesson.teacher ? fullName(lesson.teacher) : 'Any course teacher'}</dd>
          <dt>Register</dt>
          <dd>{lesson._count.attendance ? `${lesson._count.attendance} students marked` : 'Not taken'}</dd>
          {lesson.topic && (
            <>
              <dt>Topic</dt>
              <dd>{lesson.topic}</dd>
            </>
          )}
          {lesson.cancelReason && (
            <>
              <dt>Cancelled</dt>
              <dd>{lesson.cancelReason}</dd>
            </>
          )}
        </dl>
        {clashes.length > 0 && (
          <div className="alert warning">
            Saved, but it clashes with {clashes.map((c) => `${c.otherCourse?.code} (${c.kind.toLowerCase()})`).join(', ')}.
          </div>
        )}
        {editable && (
          <div className="form-grid">
            <Field label="Date" htmlFor="l-date">
              <input id="l-date" type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </Field>
            <Field label="Room" htmlFor="l-room">
              <select id="l-room" className="select" value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })}>
                <option value="">No room</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Start" htmlFor="l-start">
              <input id="l-start" type="time" className="input" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            </Field>
            <Field label="End" htmlFor="l-end">
              <input id="l-end" type="time" className="input" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            </Field>
            {lesson.status !== 'CANCELLED' && (
              <Field label="Reason if cancelling" htmlFor="l-reason" className="full">
                <input id="l-reason" className="input" value={form.cancelReason} onChange={(e) => setForm({ ...form, cancelReason: e.target.value })} />
              </Field>
            )}
          </div>
        )}
        {editable && hasRegister && (
          <p className="small muted">This lesson has a register, so it can be cancelled but not deleted.</p>
        )}
      </div>
      {confirm === 'lesson' && (
        <ConfirmDialog
          title="Delete this lesson?"
          message={
            lesson.slotId
              ? 'Only this date is removed. The course still meets every week — use "Remove weekly slot" to stop that.'
              : 'This one-off lesson will be removed from the timetable.'
          }
          busy={deleteLesson.isPending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => deleteLesson.mutate(undefined, { onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
      {confirm === 'slot' && (
        <ConfirmDialog
          title="Remove the weekly slot?"
          message={`${lesson.course.code} will no longer meet at ${lesson.startTime} on this weekday. All future lessons from this slot are deleted; lessons that already have a register are kept.`}
          confirmLabel="Remove slot"
          busy={deleteSlot.isPending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => deleteSlot.mutate(undefined, { onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </Modal>
  );
}

/** Add a lesson from the timetable: either a weekly slot (repeats for the whole course) or a single date. */
function AddLessonModal({
  courses,
  rooms,
  defaults,
  onClose,
}: {
  courses: LookupCourse[];
  rooms: Room[];
  defaults: { date: string; time: string; courseId: string; roomId: string };
  onClose: () => void;
}) {
  const notify = useToast();
  const invalidate = useInvalidate();
  const endOf = (t: string) => `${String(Math.min(23, Number(t.slice(0, 2)) + 2)).padStart(2, '0')}:${t.slice(3)}`;
  const [form, setForm] = useState({
    kind: 'weekly' as 'weekly' | 'once',
    courseId: defaults.courseId,
    date: defaults.date,
    startTime: defaults.time,
    endTime: endOf(defaults.time),
    roomId: defaults.roomId,
    teacherId: '',
  });
  const [clashes, setClashes] = useState<Clash[]>([]);
  const [busy, setBusy] = useState(false);
  const course = useGet<CourseDetail>(form.courseId ? `/admin/courses/${form.courseId}` : null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const valid = form.courseId && form.date && form.endTime > form.startTime;

  const save = async () => {
    setBusy(true);
    try {
      const common = { startTime: form.startTime, endTime: form.endTime, roomId: form.roomId || null, teacherId: form.teacherId || null };
      let found: Clash[];
      if (form.kind === 'weekly') {
        const { data } = await api.post<{ clashes: Clash[]; generated: { created: number } }>(`/admin/courses/${form.courseId}/slots`, {
          ...common,
          dayOfWeek: isoWeekday(form.date),
        });
        found = data.clashes;
        notify(`Weekly slot added · ${data.generated.created} lessons created`);
      } else {
        const { data } = await api.post<{ clashes: Clash[] }>(`/admin/courses/${form.courseId}/lessons`, { ...common, date: form.date });
        found = data.clashes;
        notify('Lesson added');
      }
      await invalidate(['/admin/timetable', '/admin/courses']);
      if (found.length) setClashes(found);
      else onClose();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const c = course.data;
  const outsideCourse = c && (form.date < isoDateOf(c.startDate) || form.date > isoDateOf(c.endDate));

  return (
    <Modal
      title="Add lesson"
      onClose={onClose}
      footer={
        clashes.length ? (
          <button type="button" className="btn" onClick={onClose}>
            Keep it anyway
          </button>
        ) : (
          <button type="button" className="btn" disabled={!valid || busy} onClick={save}>
            {form.kind === 'weekly' ? 'Add weekly slot' : 'Add lesson'}
          </button>
        )
      }
    >
      {clashes.length > 0 ? (
        <div className="alert warning" role="alert">
          Saved, but there are double bookings:
          <ul style={{ margin: '6px 0 0 18px' }}>
            {clashes.slice(0, 6).map((cl, i) => (
              <li key={i}>
                {cl.kind === 'ROOM' ? 'Room' : 'Teacher'} also booked for {cl.otherCourse?.code ?? 'another course'} on {formatDate(cl.date)} at {cl.startTime}
              </li>
            ))}
          </ul>
          <p style={{ marginTop: 6 }}>Click the lesson in the grid to move it, or keep it as it is.</p>
        </div>
      ) : (
        <div className="form-grid">
          <Field label="Course" htmlFor="add-course" required className="full">
            <select id="add-course" className="select" value={form.courseId} onChange={(e) => set({ courseId: e.target.value, teacherId: '' })}>
              <option value="">Choose a course…</option>
              {courses.map((co) => (
                <option key={co.id} value={co.id}>
                  {co.code} — {co.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="full row" role="radiogroup" aria-label="Repeat">
            <label className="checkbox">
              <input type="radio" name="kind" checked={form.kind === 'weekly'} onChange={() => set({ kind: 'weekly' })} /> Every week (for the whole course)
            </label>
            <label className="checkbox">
              <input type="radio" name="kind" checked={form.kind === 'once'} onChange={() => set({ kind: 'once' })} /> Just this date
            </label>
          </div>
          <Field
            label={form.kind === 'weekly' ? 'Day (from this date)' : 'Date'}
            htmlFor="add-date"
            hint={form.kind === 'weekly' ? `Every ${dayName(isoWeekday(form.date))}` : undefined}
            error={outsideCourse && form.kind === 'once' ? 'This date is outside the course dates' : undefined}
          >
            <input id="add-date" type="date" className="input" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Room" htmlFor="add-room">
            <select id="add-room" className="select" value={form.roomId} onChange={(e) => set({ roomId: e.target.value })}>
              <option value="">No room</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Start" htmlFor="add-start">
            <input id="add-start" type="time" className="input" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
          </Field>
          <Field label="End" htmlFor="add-end" error={form.endTime <= form.startTime ? 'Must be after the start' : undefined}>
            <input id="add-end" type="time" className="input" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
          </Field>
          <Field label="Teacher" htmlFor="add-teacher" className="full" hint={c && c.teachers.length === 0 ? 'This course has no teachers yet — add them on the course page' : undefined}>
            <select id="add-teacher" className="select" value={form.teacherId} onChange={(e) => set({ teacherId: e.target.value })} disabled={!c}>
              <option value="">Any course teacher</option>
              {c?.teachers.map((t) => (
                <option key={t.teacher.id} value={t.teacher.id}>
                  {fullName(t.teacher)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
    </Modal>
  );
}

function HolidaysTab() {
  const { can } = useAuth();
  const notify = useToast();
  const holidays = useGet<Holiday[]>('/admin/timetable/holidays', { from: addDays(todayIso(), -90) });
  const courses = useGet<LookupCourse[]>('/admin/lookup/courses');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<HolidayInput>({ title: '', startDate: todayIso(), endDate: todayIso(), courseId: null });
  const [deleting, setDeleting] = useState<Holiday | null>(null);
  const create = useSend<HolidayInput, { cancelledLessons: number }>('post', '/admin/timetable/holidays', {
    invalidate: ['/admin/timetable'],
    onSuccess: (r) => {
      notify(`Holiday added · ${r.cancelledLessons} lessons cancelled`);
      setAdding(false);
    },
  });
  const remove = useSend<string, { restoredLessons: number }>('delete', (id) => `/admin/timetable/holidays/${id}`, {
    invalidate: ['/admin/timetable'],
    onSuccess: (r) => {
      notify(`Holiday removed · ${r.restoredLessons} lessons restored`);
      setDeleting(null);
    },
  });

  return (
    <Card
      title="Holidays & closures"
      actions={
        can('TIMETABLE') && (
          <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
            <FaPlus /> Add closure
          </button>
        )
      }
    >
      {holidays.data?.length === 0 && <EmptyState>No closures planned</EmptyState>}
      <div className="list">
        {holidays.data?.map((h) => (
          <div key={h.id} className="list-row">
            <strong>{h.title}</strong>
            <span className="muted">
              {formatDate(h.startDate)}
              {h.endDate !== h.startDate && ` – ${formatDate(h.endDate)}`} · {h.course ? h.course.code : 'Whole school'}
            </span>
            <span className="small muted">{h._count.lessons} lessons cancelled</span>
            {can('TIMETABLE') ? (
              <button type="button" className="icon-btn danger" aria-label={`Remove ${h.title}`} onClick={() => setDeleting(h)}>
                <FaTrash />
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>
      {adding && (
        <Modal
          title="Add a closure"
          onClose={() => setAdding(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button type="button" className="btn" disabled={!form.title || create.isPending} onClick={() => create.mutate(form, { onError: (e) => notify(errorMessage(e), 'error') })}>
                Add and cancel lessons
              </button>
            </>
          }
        >
          <div className="form-grid">
            <Field label="Title" htmlFor="h-title" required className="full">
              <input id="h-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Bank holiday" />
            </Field>
            <Field label="From" htmlFor="h-start">
              <input id="h-start" type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="To" htmlFor="h-end">
              <input id="h-end" type="date" className="input" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
            <Field label="Applies to" htmlFor="h-course" className="full">
              <select id="h-course" className="select" value={form.courseId ?? ''} onChange={(e) => setForm({ ...form, courseId: e.target.value || null })}>
                <option value="">Whole school</option>
                {courses.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          title="Remove closure?"
          message="Lessons it cancelled will be put back on the timetable."
          confirmLabel="Remove"
          busy={remove.isPending}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </Card>
  );
}

function RoomsTab() {
  const { can } = useAuth();
  const notify = useToast();
  const rooms = useGet<Room[]>('/admin/timetable/rooms');
  const [editing, setEditing] = useState<Room | 'new' | null>(null);
  const [form, setForm] = useState<RoomInput>({ name: '', type: 'CLASSROOM' });
  const save = useSend<RoomInput>(editing && editing !== 'new' ? 'put' : 'post', editing && editing !== 'new' ? `/admin/timetable/rooms/${editing.id}` : '/admin/timetable/rooms', {
    invalidate: ['/admin/timetable/rooms', '/admin/lookup/rooms'],
    onSuccess: () => setEditing(null),
  });
  const remove = useSend<string>('delete', (id) => `/admin/timetable/rooms/${id}`, { invalidate: ['/admin/timetable/rooms', '/admin/lookup/rooms'] });
  const open = (r: Room | 'new') => {
    setForm(r === 'new' ? { name: '', type: 'CLASSROOM' } : { name: r.name, capacity: r.capacity ?? undefined, type: r.type, notes: r.notes ?? '' });
    setEditing(r);
  };

  return (
    <Card
      title="Rooms"
      actions={
        can('TIMETABLE') && (
          <button type="button" className="btn btn-sm" onClick={() => open('new')}>
            <FaPlus /> Add room
          </button>
        )
      }
    >
      <div className="list">
        {rooms.data?.map((r) => (
          <div key={r.id} className="list-row">
            <strong>{r.name}</strong>
            <span className="muted">
              {enumLabel(r.type)} {r.capacity && `· seats ${r.capacity}`} {r.notes && `· ${r.notes}`}
            </span>
            {can('TIMETABLE') ? (
              <button type="button" className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => open(r)}>
                <FaEdit />
              </button>
            ) : (
              <span />
            )}
            {can('TIMETABLE') ? (
              <button type="button" className="icon-btn danger" aria-label={`Delete ${r.name}`} onClick={() => remove.mutate(r.id, { onError: (e) => notify(errorMessage(e), 'error') })}>
                <FaTrash />
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
        {rooms.data?.length === 0 && <EmptyState>No rooms yet</EmptyState>}
      </div>
      {editing && (
        <Modal
          title={editing === 'new' ? 'Add room' : 'Edit room'}
          onClose={() => setEditing(null)}
          footer={
            <button type="button" className="btn" disabled={!form.name || save.isPending} onClick={() => save.mutate(form, { onError: (e) => notify(errorMessage(e), 'error') })}>
              Save
            </button>
          }
        >
          <div className="form-grid">
            <Field label="Name" htmlFor="r-name" required>
              <input id="r-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Seats" htmlFor="r-cap">
              <input id="r-cap" type="number" min={1} className="input" value={form.capacity ?? ''} onChange={(e) => setForm({ ...form, capacity: e.target.value ? Number(e.target.value) : undefined })} />
            </Field>
            <Field label="Type" htmlFor="r-type">
              <select id="r-type" className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as RoomInput['type'] })}>
                {ROOM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {enumLabel(t)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notes" htmlFor="r-notes">
              <input id="r-notes" className="input" value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </div>
        </Modal>
      )}
    </Card>
  );
}
