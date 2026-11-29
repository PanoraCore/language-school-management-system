import { useMemo } from 'react';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';
import type { Lesson, Meeting } from '../../api/types';
import { addDays, formatDate, formatTime, isoDateOf, startOfWeek, todayIso } from '../../lib/format';

const HOUR_PX = 56;

export interface TimetableItem {
  id: string;
  kind: 'lesson' | 'meeting';
  date: string;
  start: string; // HH:MM
  end: string;
  title: string;
  subtitle?: string;
  status?: string;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const londonTime = (iso: string) => formatTime(iso);
const londonDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(iso));

export function toTimetableItems(lessons: Lesson[], meetings: Meeting[] = []): TimetableItem[] {
  return [
    ...lessons.map((l) => ({
      id: l.id,
      kind: 'lesson' as const,
      date: isoDateOf(l.date),
      start: l.startTime,
      end: l.endTime,
      title: l.course.code,
      subtitle: [l.room?.name, l.teacher ? `${l.teacher.firstName} ${l.teacher.lastName}` : null].filter(Boolean).join(' · '),
      status: l.status,
    })),
    ...meetings.map((m) => ({
      id: m.id,
      kind: 'meeting' as const,
      date: londonDate(m.startAt),
      start: londonTime(m.startAt),
      end: londonTime(m.endAt),
      title: m.title,
      subtitle: m.room?.name ?? m.location ?? undefined,
    })),
  ];
}

/** A Monday-based week grid of lessons and meetings. */
export function WeekTimetable({
  weekStart,
  items,
  onWeekChange,
  onItemClick,
  onEmptyClick,
  days = 5,
}: {
  weekStart: string;
  items: TimetableItem[];
  onWeekChange: (weekStart: string) => void;
  onItemClick?: (item: TimetableItem) => void;
  /** Clicking empty space in a day column: the date and the hour clicked ('HH:00'). */
  onEmptyClick?: (date: string, time: string) => void;
  days?: 5 | 6 | 7;
}) {
  const today = todayIso();
  const dates = Array.from({ length: days }, (_, i) => addDays(weekStart, i));
  const weekItems = items.filter((i) => i.date >= dates[0] && i.date <= dates[dates.length - 1]);

  // Show 08:00–18:00 by default, widening to fit anything earlier or later.
  const [firstHour, lastHour] = useMemo(() => {
    let lo = 8;
    let hi = 18;
    for (const i of weekItems) {
      lo = Math.min(lo, Math.floor(minutes(i.start) / 60));
      hi = Math.max(hi, Math.ceil(minutes(i.end) / 60));
    }
    return [lo, hi];
  }, [weekItems]);
  const hours = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);
  const height = hours.length * HOUR_PX;

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 12 }}>
        <div className="row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onWeekChange(addDays(weekStart, -7))} aria-label="Previous week">
            <FaChevronLeft />
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onWeekChange(startOfWeek(today))}>
            This week
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onWeekChange(addDays(weekStart, 7))} aria-label="Next week">
            <FaChevronRight />
          </button>
        </div>
        <strong style={{ color: 'var(--navy)' }}>
          {formatDate(dates[0])} – {formatDate(dates[dates.length - 1])}
        </strong>
      </div>
      <div className="table-wrap">
        <div className="tt" style={{ ['--days' as string]: days }}>
          <div className="tt-head" />
          {dates.map((d) => (
            <div key={d} className={`tt-head ${d === today ? 'today' : ''}`}>
              {formatDate(d, { weekday: true }).replace(/ \d{4}$/, '')}
            </div>
          ))}
          <div className="tt-hours" style={{ height }}>
            {hours.map((h, i) => (
              <span key={h} className="tt-hour" style={{ top: i * HOUR_PX }}>
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {dates.map((d) => (
            <div
              key={d}
              className="tt-day"
              style={{ height, backgroundSize: `100% ${HOUR_PX}px`, cursor: onEmptyClick ? 'copy' : undefined }}
              onClick={(e) => {
                if (!onEmptyClick || e.target !== e.currentTarget) return;
                const hour = firstHour + Math.floor(e.nativeEvent.offsetY / HOUR_PX);
                onEmptyClick(d, `${String(hour).padStart(2, '0')}:00`);
              }}
            >
              {weekItems
                .filter((i) => i.date === d)
                .map((i) => {
                  const top = ((minutes(i.start) - firstHour * 60) / 60) * HOUR_PX;
                  const h = Math.max(22, ((minutes(i.end) - minutes(i.start)) / 60) * HOUR_PX - 2);
                  const cls = [
                    'tt-event',
                    i.kind === 'meeting' ? 'meeting' : '',
                    i.status === 'CANCELLED' ? 'cancelled' : '',
                    i.status === 'COMPLETED' ? 'done' : '',
                  ].join(' ');
                  return (
                    <button
                      key={`${i.kind}-${i.id}`}
                      type="button"
                      className={cls}
                      style={{ top, height: h }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onItemClick?.(i);
                      }}
                      title={`${i.title} ${i.start}–${i.end}${i.subtitle ? ` · ${i.subtitle}` : ''}`}
                    >
                      <strong>{i.title}</strong>
                      {i.start}–{i.end}
                      {i.subtitle && <div>{i.subtitle}</div>}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
      <div className="row small muted" style={{ marginTop: 10 }}>
        <span className="badge navy">Lesson</span>
        <span className="badge warning">Meeting</span>
        <span className="badge danger">Cancelled</span>
      </div>
    </div>
  );
}
