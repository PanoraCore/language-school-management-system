import type { ReactNode } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';

/**
 * Ring chart with a value in the middle — the "Finance" and "Attendance" cards from the v1 design.
 * `parts` are drawn in order; the first is the highlighted segment.
 */
export function DonutStat({
  parts,
  center,
  caption,
  label,
}: {
  parts: { name: string; value: number; color: string }[];
  center: ReactNode;
  caption?: ReactNode;
  label: string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const data = total > 0 ? parts : [{ name: 'None', value: 1, color: '#e3e6ee' }];
  return (
    <figure style={{ textAlign: 'center' }} aria-label={label}>
      <div style={{ position: 'relative', height: 170 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="68%"
              outerRadius="92%"
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((p) => (
                <Cell key={p.name} fill={p.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            fontSize: 24,
            fontWeight: 700,
            color: 'var(--navy)',
          }}
        >
          {center}
        </div>
      </div>
      {caption && <figcaption className="small muted">{caption}</figcaption>}
      <ul className="row small" style={{ justifyContent: 'center', listStyle: 'none', marginTop: 6 }}>
        {parts.map((p) => (
          <li key={p.name} className="row" style={{ gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, display: 'inline-block' }} />
            {p.name}
          </li>
        ))}
      </ul>
    </figure>
  );
}
