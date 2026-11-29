import { useMemo, useState } from 'react';
import { FaEdit, FaPlus, FaTrash } from 'react-icons/fa';
import { type CalendarEventInput, EVENT_AUDIENCES, EVENT_TYPES } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { CalendarEvent, LookupCourse } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Badge, Card, EmptyState, Field, PageHeader } from '../../../components/ui/basic';
import { MiniCalendar } from '../../../components/ui/MiniCalendar';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { addDays, enumLabel, formatDate, formatTime, todayIso } from '../../../lib/format';

const londonDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(iso));
/** 'YYYY-MM-DDTHH:MM' local (London) -> ISO. Good enough for UK dates; the browser supplies the offset. */
const toIso = (local: string) => new Date(local).toISOString();
const toLocal = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function CalendarPage() {
  const { can } = useAuth();
  const editable = can('TIMETABLE');
  const notify = useToast();
  const from = addDays(todayIso(), -60);
  const to = addDays(todayIso(), 240);
  const events = useGet<CalendarEvent[]>('/calendar', { from, to });
  const [day, setDay] = useState(todayIso());
  const [editing, setEditing] = useState<CalendarEvent | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CalendarEvent | null>(null);
  const remove = useSend<string>('delete', (id) => `/admin/calendar/${id}`, { invalidate: ['/calendar', '/admin/dashboard'] });
  const marked = useMemo(() => new Set(events.data?.map((e) => londonDay(e.startAt))), [events.data]);
  const upcoming = events.data?.filter((e) => londonDay(e.startAt) >= day).slice(0, 30) ?? [];

  return (
    <>
      <Breadcrumb items={[{ label: 'Organisation' }, { label: 'Calendar' }]} />
      <PageHeader
        title="Calendar"
        subtitle="Events, exams and deadlines. Choose who can see each event."
        actions={
          editable && (
            <button type="button" className="btn" onClick={() => setEditing('new')}>
              <FaPlus /> Add event
            </button>
          )
        }
      />
      <div className="grid" style={{ gridTemplateColumns: 'minmax(260px, 320px) minmax(0, 1fr)' }}>
        <Card>
          <MiniCalendar markedDates={marked} selected={day} onSelect={setDay} />
        </Card>
        <Card title={`From ${formatDate(day)}`}>
          {upcoming.length === 0 && <EmptyState>No events</EmptyState>}
          <div className="list">
            {upcoming.map((e) => (
              <div key={e.id} className="list-row" style={{ borderLeft: `4px solid ${e.color}` }}>
                <span>
                  <strong>{e.title}</strong>
                  {e.location && <span className="small muted"> · {e.location}</span>}
                </span>
                <span className="muted small nowrap">
                  {formatDate(e.startAt, { weekday: true })} {e.allDay ? '· all day' : `· ${formatTime(e.startAt)}`}
                </span>
                <span className="row" style={{ gap: 4 }}>
                  <Badge>{enumLabel(e.type)}</Badge>
                  <Badge tone="navy">{e.audience === 'COURSE' ? (e.course?.code ?? 'Course') : enumLabel(e.audience)}</Badge>
                </span>
                {editable ? (
                  <span className="row" style={{ gap: 2 }}>
                    <button type="button" className="icon-btn" aria-label={`Edit ${e.title}`} onClick={() => setEditing(e)}>
                      <FaEdit />
                    </button>
                    <button type="button" className="icon-btn danger" aria-label={`Delete ${e.title}`} onClick={() => setDeleting(e)}>
                      <FaTrash />
                    </button>
                  </span>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
      {editing && <EventForm event={editing === 'new' ? null : editing} defaultDay={day} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDialog
          message={`Delete "${deleting.title}"?`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </>
  );
}

function EventForm({ event, defaultDay, onClose }: { event: CalendarEvent | null; defaultDay: string; onClose: () => void }) {
  const notify = useToast();
  const courses = useGet<LookupCourse[]>('/admin/lookup/courses');
  const [form, setForm] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    start: event ? toLocal(event.startAt) : `${defaultDay}T09:00`,
    end: event?.endAt ? toLocal(event.endAt) : '',
    allDay: event?.allDay ?? false,
    location: event?.location ?? '',
    color: event?.color ?? '#4A90D9',
    type: event?.type ?? 'EVENT',
    audience: event?.audience ?? 'ALL',
    courseId: event?.courseId ?? '',
  });
  const save = useSend<CalendarEventInput>(event ? 'put' : 'post', event ? `/admin/calendar/${event.id}` : '/admin/calendar', {
    invalidate: ['/calendar', '/admin/dashboard'],
    onSuccess: () => {
      notify('Event saved');
      onClose();
    },
  });
  const submit = () =>
    save.mutate(
      {
        title: form.title,
        description: form.description,
        startAt: toIso(form.start),
        endAt: form.end ? toIso(form.end) : undefined,
        allDay: form.allDay,
        location: form.location,
        color: form.color,
        type: form.type,
        audience: form.audience,
        courseId: form.audience === 'COURSE' ? form.courseId : null,
      },
      { onError: (e) => notify(errorMessage(e), 'error') },
    );
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal
      title={event ? 'Edit event' : 'Add event'}
      onClose={onClose}
      footer={
        <button type="button" className="btn" disabled={!form.title || save.isPending || (form.audience === 'COURSE' && !form.courseId)} onClick={submit}>
          Save
        </button>
      }
    >
      <div className="form-grid">
        <Field label="Title" htmlFor="ev-title" required className="full">
          <input id="ev-title" className="input" value={form.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label="Starts" htmlFor="ev-start">
          <input id="ev-start" type="datetime-local" className="input" value={form.start} onChange={(e) => set('start', e.target.value)} />
        </Field>
        <Field label="Ends" htmlFor="ev-end">
          <input id="ev-end" type="datetime-local" className="input" value={form.end} onChange={(e) => set('end', e.target.value)} />
        </Field>
        <Field label="Type" htmlFor="ev-type">
          <select id="ev-type" className="select" value={form.type} onChange={(e) => set('type', e.target.value)}>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {enumLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Who can see it" htmlFor="ev-aud">
          <select id="ev-aud" className="select" value={form.audience} onChange={(e) => set('audience', e.target.value)}>
            {EVENT_AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {a === 'ALL' ? 'Everyone' : a === 'EMPLOYEES' ? 'Staff only' : a === 'STUDENTS' ? 'Students (and staff)' : 'One course'}
              </option>
            ))}
          </select>
        </Field>
        {form.audience === 'COURSE' && (
          <Field label="Course" htmlFor="ev-course" required className="full">
            <select id="ev-course" className="select" value={form.courseId} onChange={(e) => set('courseId', e.target.value)}>
              <option value="">Choose…</option>
              {courses.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Location" htmlFor="ev-loc">
          <input id="ev-loc" className="input" value={form.location} onChange={(e) => set('location', e.target.value)} />
        </Field>
        <Field label="Colour" htmlFor="ev-color">
          <input id="ev-color" type="color" className="input" style={{ height: 38, padding: 4 }} value={form.color} onChange={(e) => set('color', e.target.value)} />
        </Field>
        <div className="full">
          <label className="checkbox">
            <input type="checkbox" checked={form.allDay} onChange={(e) => set('allDay', e.target.checked)} /> All day
          </label>
        </div>
        <Field label="Details" htmlFor="ev-desc" className="full">
          <textarea id="ev-desc" className="textarea" value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
