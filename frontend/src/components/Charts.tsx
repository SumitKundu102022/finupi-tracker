import { useState } from 'react';
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Dashboard } from '../lib/types';
import { inr } from '../lib/format';

const RING_COLORS = ['#16A34A', '#EC4899', '#2563EB', '#F59E0B', '#8B5CF6', '#0EA5E9', '#64748B'];

const BLOCK_STYLES = [
  { fill: 'from-pink-500 to-pink-400', dot: 'bg-pink-500 ring-2 ring-pink-100', bar: 'bg-pink-500 bg-stripes' },
  { fill: 'from-blue-600 to-blue-500', dot: 'bg-blue-600 ring-2 ring-blue-100', bar: 'bg-blue-600 bg-stripes' },
  { fill: 'from-emerald-600 to-emerald-500', dot: 'bg-emerald-500 ring-2 ring-emerald-100', bar: 'bg-emerald-500 bg-stripes' },
];

export default function Charts({ data }: { data: Dashboard }) {
  const [unitMode, setUnitMode] = useState<'amount' | 'percent'>('amount');
  const daily = (data.daily ?? []).map((d) => ({ ...d, day: d.date.slice(8) }));
  const cats = data.category_breakdown ?? [];
  const totalSpend = cats.reduce((acc, c) => acc + c.total, 0);
  const topThree = cats.slice(0, 3);
  const topPct = totalSpend > 0 && topThree[0] ? Math.round((topThree[0].total / totalSpend) * 100) : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* 1. Category Share (Overlapping Striped Blocks) */}
      <div className="card flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Category Share</h3>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {totalSpend > 0 ? `${topPct}%` : '0%'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {topThree[0] ? `Top spend: ${topThree[0].category}` : 'No expenses yet'}
            </p>
          </div>

          {topThree.length > 0 && (
            <div className="space-y-2 text-right">
              {topThree.map((c, idx) => {
                const pct = totalSpend > 0 ? Math.round((c.total / totalSpend) * 100) : 0;
                const st = BLOCK_STYLES[idx % BLOCK_STYLES.length];
                return (
                  <div key={c.category} className="flex items-center justify-end gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${st.dot}`} />
                    <span className="text-xs text-slate-500">{c.category}</span>
                    <span className="text-xs font-bold text-slate-900 tabular-nums">{pct}%</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {topThree.length === 0 ? (
          <Empty label="No category data yet this month" />
        ) : (
          <div className="grid h-44 grid-cols-3 items-end gap-2.5 pt-2">
            {topThree.map((c, idx) => {
              const pct = totalSpend > 0 ? (c.total / totalSpend) * 100 : 0;
              const heightPct = Math.max(38, Math.min(100, Math.round(pct * 1.45)));
              const st = BLOCK_STYLES[idx % BLOCK_STYLES.length];
              return (
                <div
                  key={c.category}
                  style={{ height: `${heightPct}%` }}
                  title={`${c.category}: ${inr(c.total)}`}
                  className={`relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-b ${st.fill} bg-stripes p-2.5 text-white shadow-sm`}
                >
                  <span className="inline-block w-fit rounded-lg bg-white/25 px-2 py-0.5 text-[11px] font-semibold backdrop-blur-sm tabular-nums">
                    {inr(c.total)}
                  </span>
                  <span className="truncate text-[11px] font-semibold text-white/95">
                    {c.category}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Spending Status (Segmented Ring + Striped Progress Bars) */}
      <div className="card flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Spending Status</h3>
          <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setUnitMode('amount')}
              className={`rounded-full px-2.5 py-1 transition ${unitMode === 'amount' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              ₹
            </button>
            <button
              type="button"
              onClick={() => setUnitMode('percent')}
              className={`rounded-full px-2.5 py-1 transition ${unitMode === 'percent' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              %
            </button>
          </div>
        </div>

        {cats.length === 0 ? (
          <Empty label="No transactions yet this month" />
        ) : (
          <>
            <div className="relative mx-auto h-40 w-44">
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={cats}
                    dataKey="total"
                    nameKey="category"
                    innerRadius={52}
                    outerRadius={70}
                    paddingAngle={4}
                    cornerRadius={8}
                    stroke="none"
                  >
                    {cats.map((_, i) => (
                      <Cell key={i} fill={RING_COLORS[i % RING_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => inr(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-sm font-bold text-slate-900 tabular-nums">{inr(totalSpend)}</span>
                <span className="text-[10px] font-medium text-slate-400">total spent</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {topThree.map((c, idx) => {
                const pct = totalSpend > 0 ? Math.round((c.total / totalSpend) * 100) : 0;
                const st = BLOCK_STYLES[idx % BLOCK_STYLES.length];
                return (
                  <div key={c.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600">{c.category}</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {unitMode === 'amount' ? inr(c.total) : `${pct}%`}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${st.bar}`}
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 3. Cashflow Trend (Smooth Line Chart + Credited/Debited Summary) */}
      <div className="card flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Cashflow Trend</h3>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            Daily
          </span>
        </div>

        <div className="rounded-2xl bg-slate-50/90 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-white">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              Credited
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-slate-700">
              <span className="h-2 w-2 rounded-full bg-pink-500" />
              Debited
            </span>
          </div>

          {daily.length === 0 ? (
            <div className="grid h-36 place-items-center text-xs text-slate-400">
              No daily trend yet this month
            </div>
          ) : (
            <div className="h-36">
              <ResponsiveContainer>
                <LineChart data={daily} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={true} horizontal={false} stroke="#E2E8F0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v) => inr(Number(v))}
                    labelFormatter={(l) => `Day ${l}`}
                    contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 12 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="credited"
                    name="Credited"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#2563EB', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="debited"
                    name="Debited"
                    stroke="#EC4899"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#EC4899', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <div>
            <p className="text-[11px] text-slate-500">Total credited</p>
            <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
              {inr(data.kpis?.total_credited ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Total debited</p>
            <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
              {inr(data.kpis?.total_expenses ?? 0)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

const Empty = ({ label }: { label: string }) => (
  <p className="grid h-44 place-items-center rounded-2xl bg-slate-50/70 text-xs text-slate-400">{label}</p>
);
