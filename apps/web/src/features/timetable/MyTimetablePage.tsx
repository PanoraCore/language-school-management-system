import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGet } from '../../api/hooks';
import type { Meeting, Timetable } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Card, PageHeader } from '../../components/ui/basic';
import { Modal } from '../../components/ui/Modal';
import { toTimetableItems, WeekTimetable } from '../../components/ui/WeekTimetable';
import { addDays, enumLabel, formatDateTime, fullName, startOfWeek, todayIso } from '../../lib/format';
import { useToast } from '../../components/Toast';
import { api, errorMessage } from '../../api/client';
import { useInvalidate } from '../../api/hooks';

/** Teacher / student week view: lessons (and meetings for teachers). */
export function MyTimetablePage({ endpoint, lessonLink }: { endpoint: string; lessonLink?: (lessonId: string) => string }) {
  const [week, setWeek] = useState(startOfWeek(todayIso()));
  const data = useGet<Timetable>(endpoint, { from: week, to: addDays(week, 6) });
  const navigate = useNavigate();
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const hasWeekend = data.data?.lessons.some((l) => {
    const d = new Date(`${l.date.slice(0, 10)}T00:00:00Z`).getUTCDay();
    return d === 0 || d === 6;
  });

  return (
    <>
      <PageHeader title="Timetable" subtitle="Your lessons and meetings for the week" />
      <Card>
        <WeekTimetable
          weekStart={week}
          onWeekChange={setWeek}
          days={hasWeekend ? 7 : 5}
          items={toTimetableItems(data.data?.lessons ?? [], data.data?.meetings ?? [])}
          onItemClick={(item) => {
            if (item.kind === 'lesson' && lessonLink) navigate(lessonLink(item.id));
            if (item.kind === 'meeting') setMeeting(data.data?.meetings.find((m) => m.id === item.id) ?? null);
          }}
        />
      </Card>
      {meeting && <MeetingDetail meeting={meeting} onClose={() => setMeeting(null)} />}
    </>
  );
}

export function MeetingDetail({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const { user } = useAuth();
  const notify = useToast();
  const invalidate = useInvalidate();
  const mine = meeting.attendees.find((a) => a.user.id === user?.id);
  const respond = async (response: 'ACCEPTED' | 'DECLINED') => {
    try {
      await api.post(`/me/meetings/${meeting.id}/response`, { response });
      await invalidate(['/me/meetings', '/teacher/timetable', '/admin/meetings', '/admin/dashboard', '/teacher/dashboard']);
      notify(response === 'ACCEPTED' ? 'Accepted' : 'Declined');
      onClose();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };
  return (
    <Modal
      title={meeting.title}
      onClose={onClose}
      footer={
        mine &&
        meeting.organizer.id !== user?.id && (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => respond('DECLINED')}>
              Decline
            </button>
            <button type="button" className="btn" onClick={() => respond('ACCEPTED')}>
              Accept
            </button>
          </>
        )
      }
    >
      <dl className="dl">
        <dt>When</dt>
        <dd>
          {formatDateTime(meeting.startAt)} – {formatDateTime(meeting.endAt).slice(-5)}
        </dd>
        <dt>Where</dt>
        <dd>{meeting.room?.name ?? meeting.location ?? '—'}</dd>
        <dt>Organiser</dt>
        <dd>{fullName(meeting.organizer)}</dd>
        <dt>Attendees</dt>
        <dd>
          {meeting.attendees.map((a) => (
            <div key={a.user.id}>
              {fullName(a.user)} <span className="small muted">({enumLabel(a.response)})</span>
            </div>
          ))}
        </dd>
      </dl>
      {meeting.description && <p style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>{meeting.description}</p>}
    </Modal>
  );
}
