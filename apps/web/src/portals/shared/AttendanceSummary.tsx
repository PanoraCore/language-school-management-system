import type { StudentAttendance } from '../../api/types';
import { Card, EmptyState, ProgressBar, StatCard, StatusBadge } from '../../components/ui/basic';
import { formatDate, percent } from '../../lib/format';

/** Attendance overview for one student: overall rate, per-course rates and the recent register marks. */
export function AttendanceSummary({ data, recent = 30 }: { data: StudentAttendance; recent?: number }) {
  const { overall } = data;
  return (
    <div className="stack">
      <div className="grid grid-4">
        <StatCard label="Attendance rate" value={percent(overall.rate)} hint="Present + late, excluding excused" />
        <StatCard label="Present" value={overall.counts.PRESENT} />
        <StatCard label="Late" value={overall.counts.LATE} />
        <StatCard label="Absent" value={overall.counts.ABSENT} hint={`${overall.counts.EXCUSED} excused`} />
      </div>
      <Card title="By course">
        {data.courses.length === 0 ? (
          <EmptyState>No registers taken yet</EmptyState>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            {data.courses.map((c) => (
              <div key={c.course.id}>
                <div className="row-between small" style={{ marginBottom: 4 }}>
                  <span>
                    <strong>{c.course.code}</strong> {c.course.name}
                  </span>
                  <span>
                    {percent(c.rate)} · {c.counts.ABSENT} absent
                  </span>
                </div>
                <ProgressBar value={c.rate ?? 0} label={`${c.course.code} attendance`} />
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Recent lessons">
        {data.records.length === 0 ? (
          <EmptyState>Nothing recorded yet</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Course</th>
                  <th>Topic</th>
                  <th>Status</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {data.records.slice(0, recent).map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">
                      {formatDate(r.lesson.date, { weekday: true })} <span className="faint">{r.lesson.startTime}</span>
                    </td>
                    <td>{r.lesson.course.code}</td>
                    <td>{r.lesson.topic ?? '—'}</td>
                    <td>
                      <StatusBadge value={r.status} label={r.status === 'LATE' && r.minutesLate ? `Late ${r.minutesLate}m` : undefined} />
                    </td>
                    <td className="muted">{r.note ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
