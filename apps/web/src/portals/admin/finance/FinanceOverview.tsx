import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FaArrowDown, FaArrowUp, FaExclamationCircle, FaFileInvoice } from 'react-icons/fa';
import { useGet } from '../../../api/hooks';
import type { FinanceSummary } from '../../../api/types';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, PageHeader, QueryState, StatCard } from '../../../components/ui/basic';
import { money, startOfMonth, todayIso } from '../../../lib/format';

const monthLabel = (ym: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${ym}-01T00:00:00Z`));

export function FinanceOverviewPage() {
  const today = todayIso();
  const [range, setRange] = useState({ from: startOfMonth(today), to: today });
  const summary = useGet<FinanceSummary>('/admin/finance/summary', range);

  return (
    <>
      <Breadcrumb items={[{ label: 'Finance' }, { label: 'Overview' }]} />
      <PageHeader
        title="Finance"
        subtitle="Money in and out"
        actions={
          <div className="row">
            <label className="small muted" htmlFor="f-from">
              From
            </label>
            <input id="f-from" type="date" className="input" style={{ width: 150 }} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
            <label className="small muted" htmlFor="f-to">
              to
            </label>
            <input id="f-to" type="date" className="input" style={{ width: 150 }} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          </div>
        }
      />
      <QueryState query={summary}>
        {(s) => (
          <div className="stack">
            <div className="grid grid-4">
              <StatCard label="Money in" value={money(s.moneyIn)} icon={<FaArrowDown />} hint={`${money(s.received)} from students · ${money(s.otherIncome)} other`} />
              <StatCard label="Money out" value={money(s.moneyOut)} icon={<FaArrowUp />} hint={`Net ${money(s.net)}`} />
              <StatCard label="Invoiced" value={money(s.invoiced)} icon={<FaFileInvoice />} hint="Issued in this period" />
              <StatCard
                label="Outstanding"
                value={money(s.outstanding)}
                icon={<FaExclamationCircle />}
                hint={
                  <Link to="/admin/finance/invoices?status=OVERDUE">
                    {money(s.overdue)} overdue · {s.outstandingCount} invoices
                  </Link>
                }
              />
            </div>
            <Card title="Last 12 months">
              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={s.monthly.map((m) => ({ ...m, label: monthLabel(m.month) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e3e6ee" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                    <YAxis tickFormatter={(v) => `£${Math.round(Number(v) / 1000)}k`} tickLine={false} axisLine={false} fontSize={12} width={48} />
                    <Tooltip formatter={(v) => money(Number(v))} />
                    <Legend />
                    <Bar dataKey="moneyIn" name="Money in" fill="#3D4F7C" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="moneyOut" name="Money out" fill="#C5CBD8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        )}
      </QueryState>
    </>
  );
}
