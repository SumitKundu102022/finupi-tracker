import { useState } from 'react';
import { motion } from 'framer-motion';
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Dashboard } from '../lib/types';
import { inr } from '../lib/format';
import { EASE_OUT, SNAPPY_SPRING, staggerContainer, staggerItem } from '../lib/motion';

const RING_COLORS = ['#10B981', '#EC4899', '#3B82F6', '#F59E0B', '#8B5CF6', '#0EA5E9', '#64748B'];

const BLOCK_STYLES = [
  { fill: 'from-pink-500 to-pink-400', dot: 'bg-pink-500 ring-2 ring-pink-500/25', bar: 'bg-pink-500 bg-stripes' },
  { fill: 'from-blue-600 to-blue-500', dot: 'bg-blue-500 ring-2 ring-blue-500/25', bar: 'bg-blue-500 bg-stripes' },
  { fill: 'from-emerald-600 to-emerald-500', dot: 'bg-[#10B981] ring-2 ring-[#10B981]/25', bar: 'bg-[#10B981] bg-stripes' },
];

export default function Charts({ data }: { data: Dashboard }) {
  const [unitMode, setUnitMode] = useState<'amount' | 'percent'>('amount');
  const daily = (data.daily ?? []).map((d) => ({ ...d, day: d.date.slice(8) }));
  const cats = data.category_breakdown ?? [];
  const totalSpend = cats.reduce((acc, c) => acc + c.total, 0);
  const topThree = cats.slice(0, 3);
  const topPct = totalSpend > 0 && topThree[0] ? Math.round((topThree[0].total / totalSpend) * 100) : 0;

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="grid gap-4 lg:grid-cols-3"
    >
      {/* 1. Category Share (Overlapping Striped Blocks) */}
      <motion.div
        variants={staggerItem}
        className="card-dark flex flex-col justify-between gap-4 transition-colors hover:border-[#2C3C52]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Category Share</h3>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#F8FAFC] tabular-nums">
              {totalSpend > 0 ? `${topPct}%` : '0%'}
            </p>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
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
                    <span className="text-xs text-[#94A3B8]">{c.category}</span>
                    <span className="text-xs font-bold text-[#F8FAFC] tabular-nums">{pct}%</span>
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
                <motion.div
                  key={c.category}
                  initial={{ scaleY: 0, opacity: 0.6 }}
                  animate={{ scaleY: 1, opacity: 1 }}
                  transition={{ duration: 0.4, ease: EASE_OUT, delay: idx * 0.05 }}
                  style={{ height: `${heightPct}%`, transformOrigin: 'bottom' }}
                  title={`${c.category}: ${inr(c.total)}`}
                  className={`relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-b ${st.fill} bg-stripes p-2.5 text-white shadow-sm`}
                >
                  <span className="inline-block w-fit rounded-lg bg-black/25 px-2 py-0.5 text-[11px] font-semibold backdrop-blur-sm tabular-nums">
                    {inr(c.total)}
                  </span>
                  <span className="truncate text-[11px] font-semibold text-white/95">
                    {c.category}
                  </span>
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* 2. Spending Status (Segmented Ring + Striped Progress Bars) */}
      <motion.div
        variants={staggerItem}
        className="card-dark flex flex-col justify-between gap-3 transition-colors hover:border-[#2C3C52]"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#F8FAFC]">Spending Status</h3>
          <div className="inline-flex rounded-full border border-[#243142] bg-[#0F1620] p-0.5 text-xs font-semibold">
            {([
              { id: 'amount', label: '₹' },
              { id: 'percent', label: '%' },
            ] as const).map((tab) => {
              const active = unitMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUnitMode(tab.id)}
                  className={`relative rounded-full px-2.5 py-1 transition-colors ${active ? 'text-[#052E16]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'}`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeFilterPill-chartUnit"
                      transition={SNAPPY_SPRING}
                      className="absolute inset-0 rounded-full bg-[#10B981] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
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
                  <Tooltip
                    formatter={(v) => inr(Number(v))}
                    contentStyle={{ backgroundColor: '#0F1620', borderColor: '#243142', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }}
                    itemStyle={{ color: '#F8FAFC' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-sm font-bold text-[#F8FAFC] tabular-nums">{inr(totalSpend)}</span>
                <span className="text-[10px] font-medium text-[#94A3B8]">total spent</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {topThree.map((c, idx) => {
                const pct = totalSpend > 0 ? Math.round((c.total / totalSpend) * 100) : 0;
                const st = BLOCK_STYLES[idx % BLOCK_STYLES.length];
                return (
                  <div key={c.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#CBD5E1]">{c.category}</span>
                      <span className="font-semibold text-[#F8FAFC] tabular-nums">
                        {unitMode === 'amount' ? inr(c.total) : `${pct}%`}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full border border-[#1F2A38] bg-[#0F1620]">
                      <motion.div
                        className={`h-full rounded-full ${st.bar}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.4, ease: EASE_OUT, delay: idx * 0.05 }}
                        style={{ width: `${Math.max(8, pct)}%`, transformOrigin: 'left' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </motion.div>

      {/* 3. Cashflow Trend (Smooth Line Chart + Credited/Debited Summary) */}
      <motion.div
        variants={staggerItem}
        className="card-dark flex flex-col justify-between gap-3 transition-colors hover:border-[#2C3C52]"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#F8FAFC]">Cashflow Trend</h3>
          <span className="rounded-full border border-[#243142] bg-[#18212E] px-3 py-1 text-xs font-medium text-[#94A3B8]">
            Daily
          </span>
        </div>

        <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-[#F8FAFC]">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              Credited
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-[#CBD5E1]">
              <span className="h-2 w-2 rounded-full bg-pink-500" />
              Debited
            </span>
          </div>

          {daily.length === 0 ? (
            <div className="grid h-36 place-items-center text-xs text-[#64748B]">
              No daily trend yet this month
            </div>
          ) : (
            <div className="h-36">
              <ResponsiveContainer>
                <LineChart data={daily} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={true} horizontal={false} stroke="#1F2A38" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v) => inr(Number(v))}
                    labelFormatter={(l) => `Day ${l}`}
                    contentStyle={{ backgroundColor: '#131A24', borderColor: '#243142', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8' }}
                    itemStyle={{ color: '#F8FAFC' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="credited"
                    name="Credited"
                    stroke="#3B82F6"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#3B82F6', strokeWidth: 0 }}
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
            <p className="text-[11px] text-[#94A3B8]">Total credited</p>
            <p className="mt-0.5 text-base font-bold text-[#F8FAFC] tabular-nums">
              {inr(data.kpis?.total_credited ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#94A3B8]">Total debited</p>
            <p className="mt-0.5 text-base font-bold text-[#F8FAFC] tabular-nums">
              {inr(data.kpis?.total_expenses ?? 0)}
            </p>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

const Empty = ({ label }: { label: string }) => (
  <p className="grid h-44 place-items-center rounded-2xl border border-[#1F2A38] bg-[#0F1620] text-xs text-[#64748B]">{label}</p>
);
