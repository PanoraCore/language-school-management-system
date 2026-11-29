import { useMemo, useState } from 'react';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';
import { addDays, endOfMonth, startOfMonth, startOfWeek, todayIso } from '../../lib/format';

/** Month grid with dots on days that have something on (dashboard calendar card). */
export function MiniCalendar({
  markedDates,
  selected,
  onSelect,
}: {
  markedDates: Set<string>;
  selected?: string;
  onSelect?: (iso: string) => void;
}) {
  const today = todayIso();
  const [month, setMonth] = useState(startOfMonth(selected ?? today));

  const days = useMemo(() => {
    const first = startOfWeek(month);
    const last = endOfMonth(month);
    const out: string[] = [];
    for (let d = first; d <= last || out.length % 7 !== 0; d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);

  const shift = (months: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + months, 1));
    setMonth(d.toISOString().slice(0, 10));
  };

  const title = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}T00:00:00Z`),
  );

  return (
    <div className="cal">
      <div className="row-between" style={{ marginBottom: 6 }}>
        <strong style={{ color: 'var(--navy)' }}>{title}</strong>
        <div className="row" style={{ gap: 2 }}>
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}>
            <FaChevronLeft />
          </button>
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => shift(1)}>
            <FaChevronRight />
          </button>
        </div>
      </div>
      <div className="cal-grid">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="cal-dow">
            {d}
          </span>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className={[
              'cal-day',
              d.slice(0, 7) !== month.slice(0, 7) ? 'other' : '',
              d === today ? 'today' : '',
              d === selected ? 'selected' : '',
            ].join(' ')}
            aria-label={d}
            aria-pressed={d === selected}
            onClick={() => onSelect?.(d)}
          >
            {Number(d.slice(8))}
            {markedDates.has(d) && <span className="dot" />}
          </button>
        ))}
      </div>
    </div>
  );
}
