import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ATTENDANCE_STATUSES, type AttendanceStatus } from '@lsms/shared';
import { api, errorMessage } from '../../api/client';
import { useGet, useInvalidate, useSend } from '../../api/hooks';
import type { Register } from '../../api/types';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Card, PageHeader, PersonName, QueryState, StatusBadge } from '../../components/ui/basic';
import { useToast } from '../../components/Toast';
import { enumLabel, formatDate, isoDateOf, todayIso } from '../../lib/format';

export interface RegisterRow {
  status: AttendanceStatus | '';
  minutesLate: string;
  note: string;
}

/**
 * The attendance sheet: one row per student with Present / Late / Absent / Excused.
 * Kept separate from the page so it can be tested on its own.
 */
export function AttendanceSheet({
  register,
  onSave,
  saving,
}: {
  register: Register;
  onSave: (records: { studentId: string; status: AttendanceStatus; minutesLate?: number; note?: string }[]) => void;
  saving?: boolean;
}) {
  const [rows, setRows] = useState<Record<string, RegisterRow>>({});
  useEffect(() => {
    setRows(
      Object.fromEntries(
        register.rows.map((r) => [
          r.student.id,
          { status: r.attendance?.status ?? '', minutesLate: r.attendance?.minutesLate ? String(r.attendance.minutesLate) : '', note: r.attendance?.note ?? '' },
        ]),
      ),
    );
  }, [register]);

  const set = (id: string, patch: Partial<RegisterRow>) => setRows((rs) => ({ ...rs, [id]: { ...rs[id], ...patch } }));
  const unmarked = register.rows.filter((r) => !rows[r.student.id]?.status).length;
  const future = isoDateOf(register.lesson.date) > todayIso();

  const save = () =>
    onSave(
      register.rows
        .filter((r) => rows[r.student.id]?.status)
        .map((r) => {
          const row = rows[r.student.id];
          return {
            studentId: r.student.id,
            status: row.status as AttendanceStatus,
            minutesLate: row.status === 'LATE' && row.minutesLate ? Number(row.minutesLate) : undefined,
            note: row.note || undefined,
          };
        }),
    );

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setRows((rs) => Object.fromEntries(Object.entries(rs).map(([id, r]) => [id, { ...r, status: r.status || 'PRESENT' }])))}
        >
          Mark everyone else present
        </button>
        <span className="small muted">{unmarked === 0 ? 'Everyone marked' : `${unmarked} not marked yet`}</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Attendance</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {register.rows.map((r) => {
              const row = rows[r.student.id] ?? { status: '', minutesLate: '', note: '' };
              return (
                <tr key={r.student.id}>
                  <td>
                    <PersonName user={r.student} sub={r.enrolmentStatus !== 'ACTIVE' ? enumLabel(r.enrolmentStatus) : r.student.studentProfile?.studentNumber} />
                  </td>
                  <td>
                    <div className="row" role="radiogroup" aria-label={`Attendance for ${r.student.firstName} ${r.student.lastName}`}>
                      {ATTENDANCE_STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          role="radio"
                          aria-checked={row.status === s}
                          className={`btn btn-sm ${row.status === s ? (s === 'ABSENT' ? 'btn-danger' : '') : 'btn-secondary'}`}
                          onClick={() => set(r.student.id, { status: s })}
                        >
                          {enumLabel(s)}
                        </button>
                      ))}
                      {row.status === 'LATE' && (
                        <input
                          className="input"
                          style={{ width: 90 }}
                          type="number"
                          min={1}
                          placeholder="mins"
                          aria-label={`Minutes late for ${r.student.firstName}`}
                          value={row.minutesLate}
                          onChange={(e) => set(r.student.id, { minutesLate: e.target.value })}
                        />
                      )}
                    </div>
                  </td>
                  <td>
                    <input className="input" aria-label={`Note for ${r.student.firstName}`} value={row.note} onChange={(e) => set(r.student.id, { note: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="form-actions">
        {future && <span className="field-error">Registers can be taken on or after the lesson day.</span>}
        <button type="button" className="btn" disabled={saving || future || unmarked === register.rows.length} onClick={save}>
          {saving ? 'Saving…' : 'Save register'}
        </button>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { lessonId } = useParams();
  const register = useGet<Register>(`/teacher/lessons/${lessonId}/register`);
  const notify = useToast();
  const invalidate = useInvalidate();
  const [topic, setTopic] = useState<string | null>(null);
  const save = useSend<{ records: unknown[] }>('put', `/teacher/lessons/${lessonId}/attendance`, {
    invalidate: [`/teacher/lessons/${lessonId}`, '/teacher/courses', '/teacher/dashboard'],
    onSuccess: () => notify('Register saved'),
  });
  const saveTopic = async () => {
    try {
      await api.patch(`/teacher/lessons/${lessonId}`, { topic });
      await invalidate([`/teacher/lessons/${lessonId}`]);
      setTopic(null);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <QueryState query={register}>
      {(reg) => (
        <>
          <Breadcrumb
            items={[
              { label: 'My Courses', to: '/teacher/courses' },
              { label: reg.lesson.course.code, to: `/teacher/courses/${reg.lesson.course.id}?tab=lessons` },
              { label: 'Register' },
            ]}
          />
          <PageHeader
            title={`Register · ${reg.lesson.course.code}`}
            subtitle={`${formatDate(reg.lesson.date, { weekday: true })} ${reg.lesson.startTime}–${reg.lesson.endTime} · ${reg.lesson.room?.name ?? 'No room'}`}
            actions={<StatusBadge value={reg.lesson.status} />}
          />
          <div className="stack">
            <Card title="Lesson topic">
              {topic === null ? (
                <div className="row">
                  <span>{reg.lesson.topic ?? <span className="muted">Not set</span>}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTopic(reg.lesson.topic ?? '')}>
                    Edit
                  </button>
                </div>
              ) : (
                <div className="row">
                  <input className="input" style={{ maxWidth: 400 }} aria-label="Lesson topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
                  <button type="button" className="btn btn-sm" onClick={saveTopic}>
                    Save
                  </button>
                </div>
              )}
            </Card>
            <Card title="Attendance">
              {reg.lesson.status === 'CANCELLED' ? (
                <p className="muted">This lesson was cancelled{reg.lesson.cancelReason ? `: ${reg.lesson.cancelReason}` : ''}.</p>
              ) : (
                <AttendanceSheet
                  register={reg}
                  saving={save.isPending}
                  onSave={(records) => save.mutate({ records }, { onError: (e) => notify(errorMessage(e), 'error') })}
                />
              )}
            </Card>
            <Link to={`/teacher/courses/${reg.lesson.course.id}?tab=lessons`}>← Back to lessons</Link>
          </div>
        </>
      )}
    </QueryState>
  );
}
