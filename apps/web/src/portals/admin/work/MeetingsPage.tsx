import { useState } from 'react';
import { FaEdit, FaPlus, FaTrash } from 'react-icons/fa';
import type { MeetingInput } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { LookupEmployee, Meeting, Room } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, EmptyState, Field, PageHeader, StatusBadge } from '../../../components/ui/basic';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { addDays, enumLabel, formatDate, formatTime, fullName, todayIso } from '../../../lib/format';
import { MeetingDetail } from '../../../features/timetable/MyTimetablePage';

const toLocal = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Meetings between staff. Managers see every meeting and can arrange them; others see their own. */
export function MeetingsPage() {
  const { can, user } = useAuth();
  const manager = can('MEETINGS_TASKS');
  const notify = useToast();
  const [range] = useState({ from: addDays(todayIso(), -30), to: addDays(todayIso(), 90) });
  const [scope, setScope] = useState<'mine' | 'all'>(manager ? 'all' : 'mine');
  const meetings = useGet<Meeting[]>(scope === 'all' ? '/admin/meetings' : '/me/meetings', range);
  const [editing, setEditing] = useState<Meeting | 'new' | null>(null);
  const [viewing, setViewing] = useState<Meeting | null>(null);
  const [deleting, setDeleting] = useState<Meeting | null>(null);
  const remove = useSend<string>('delete', (id) => `/admin/meetings/${id}`, { invalidate: ['/admin/meetings', '/me/meetings', '/admin/dashboard'] });
  const today = todayIso();
  const upcoming = meetings.data?.filter((m) => m.endAt.slice(0, 10) >= today) ?? [];
  const past = meetings.data?.filter((m) => m.endAt.slice(0, 10) < today).reverse() ?? [];

  const row = (m: Meeting) => {
    const mine = m.attendees.find((a) => a.user.id === user?.id);
    return (
      <div key={m.id} className="list-row">
        <button type="button" className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start', padding: 0 }} onClick={() => setViewing(m)}>
          <strong>{m.title}</strong>
        </button>
        <span className="muted small">
          {formatDate(m.startAt, { weekday: true })} {formatTime(m.startAt)}–{formatTime(m.endAt)} · {m.room?.name ?? m.location ?? 'TBC'} ·{' '}
          {m.attendees.length} people · by {fullName(m.organizer)}
        </span>
        {mine ? <StatusBadge value={mine.response} label={enumLabel(mine.response)} /> : <span />}
        {manager ? (
          <span className="row" style={{ gap: 2 }}>
            <button type="button" className="icon-btn" aria-label={`Edit ${m.title}`} onClick={() => setEditing(m)}>
              <FaEdit />
            </button>
            <button type="button" className="icon-btn danger" aria-label={`Cancel ${m.title}`} onClick={() => setDeleting(m)}>
              <FaTrash />
            </button>
          </span>
        ) : (
          <span />
        )}
      </div>
    );
  };

  return (
    <>
      <Breadcrumb items={[{ label: 'Work' }, { label: 'Meetings' }]} />
      <PageHeader
        title="Meetings"
        actions={
          <>
            {manager && (
              <>
                <button type="button" className={`btn btn-sm ${scope === 'all' ? '' : 'btn-secondary'}`} onClick={() => setScope('all')}>
                  All meetings
                </button>
                <button type="button" className={`btn btn-sm ${scope === 'mine' ? '' : 'btn-secondary'}`} onClick={() => setScope('mine')}>
                  My meetings
                </button>
                <button type="button" className="btn" onClick={() => setEditing('new')}>
                  <FaPlus /> Arrange meeting
                </button>
              </>
            )}
          </>
        }
      />
      <div className="stack">
        <Card title="Upcoming">
          {upcoming.length === 0 ? <EmptyState>No upcoming meetings</EmptyState> : <div className="list">{upcoming.map(row)}</div>}
        </Card>
        {past.length > 0 && (
          <Card title="Recent">
            <div className="list">{past.slice(0, 15).map(row)}</div>
          </Card>
        )}
      </div>
      {editing && <MeetingForm meeting={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {viewing && <MeetingDetail meeting={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Cancel meeting?"
          message={`"${deleting.title}" will be removed from everyone's timetable.`}
          confirmLabel="Cancel meeting"
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </>
  );
}

function MeetingForm({ meeting, onClose }: { meeting: Meeting | null; onClose: () => void }) {
  const notify = useToast();
  const people = useGet<LookupEmployee[]>('/admin/lookup/employees');
  const rooms = useGet<Room[]>('/admin/lookup/rooms');
  const [form, setForm] = useState({
    title: meeting?.title ?? '',
    description: meeting?.description ?? '',
    start: meeting ? toLocal(meeting.startAt) : `${addDays(todayIso(), 1)}T12:00`,
    end: meeting ? toLocal(meeting.endAt) : `${addDays(todayIso(), 1)}T13:00`,
    roomId: meeting?.room?.id ?? '',
    location: meeting?.location ?? '',
    attendeeIds: meeting?.attendees.map((a) => a.user.id) ?? [],
  });
  const save = useSend<MeetingInput>(meeting ? 'put' : 'post', meeting ? `/admin/meetings/${meeting.id}` : '/admin/meetings', {
    invalidate: ['/admin/meetings', '/me/meetings', '/admin/dashboard', '/teacher/timetable'],
    onSuccess: () => {
      notify(meeting ? 'Meeting updated' : 'Meeting arranged — invitations sent');
      onClose();
    },
  });
  const toggle = (id: string) =>
    setForm((f) => ({ ...f, attendeeIds: f.attendeeIds.includes(id) ? f.attendeeIds.filter((x) => x !== id) : [...f.attendeeIds, id] }));
  const valid = form.title && form.attendeeIds.length > 0 && form.end > form.start;

  return (
    <Modal
      title={meeting ? 'Edit meeting' : 'Arrange a meeting'}
      onClose={onClose}
      wide
      footer={
        <button
          type="button"
          className="btn"
          disabled={!valid || save.isPending}
          onClick={() =>
            save.mutate(
              {
                title: form.title,
                description: form.description,
                startAt: new Date(form.start).toISOString(),
                endAt: new Date(form.end).toISOString(),
                roomId: form.roomId || null,
                location: form.location,
                attendeeIds: form.attendeeIds,
              },
              { onError: (e) => notify(errorMessage(e), 'error') },
            )
          }
        >
          Save
        </button>
      }
    >
      <div className="form-grid">
        <Field label="Title" htmlFor="m-title" required className="full">
          <input id="m-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Starts" htmlFor="m-start">
          <input id="m-start" type="datetime-local" className="input" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
        </Field>
        <Field label="Ends" htmlFor="m-end" error={form.end <= form.start ? 'Must be after the start' : undefined}>
          <input id="m-end" type="datetime-local" className="input" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
        </Field>
        <Field label="Room" htmlFor="m-room">
          <select id="m-room" className="select" value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })}>
            <option value="">No room</option>
            {rooms.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Or location" htmlFor="m-loc" hint="e.g. Online (Teams)">
          <input id="m-loc" className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
        </Field>
        <fieldset className="full" style={{ border: 0 }}>
          <legend className="field-label" style={{ marginBottom: 8 }}>
            Invite ({form.attendeeIds.length} selected)
          </legend>
          <div className="grid grid-3" style={{ gap: 6, maxHeight: 220, overflowY: 'auto' }}>
            {people.data?.map((p) => (
              <label key={p.id} className="checkbox">
                <input type="checkbox" checked={form.attendeeIds.includes(p.id)} onChange={() => toggle(p.id)} />
                <span>
                  {fullName(p)} <span className="small muted">{p.employeeProfile?.jobTitle ?? enumLabel(p.role)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Agenda" htmlFor="m-desc" className="full">
          <textarea id="m-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
