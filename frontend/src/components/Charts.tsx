import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Dashboard } from '../lib/types';
import { inr } from '../lib/format';

const COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9', '#a855f7', '#64748b'];

export default function Charts({ data }: { data: Dashboard }) {
  const daily = (data.daily ?? []).map((d) => ({ ...d, day: d.date.slice(8) }));
  const cats = data.category_breakdown ?? [];
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="card lg:col-span-3">
        <h3 className="mb-3 text-sm font-medium text-slate-700">Daily credits and debits</h3>
        {daily.length === 0 ? <Empty /> : (
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={daily}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} width={56} />
                <Tooltip formatter={(v) => inr(Number(v))} labelFormatter={(l) => `Day ${l}`} />
                <Legend />
                <Bar dataKey="debited" name="Debited" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="credited" name="Credited" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      <div className="card lg:col-span-2">
        <h3 className="mb-3 text-sm font-medium text-slate-700">Spending by category</h3>
        {cats.length === 0 ? <Empty /> : (
          <div className="h-64">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={cats} dataKey="total" nameKey="category" innerRadius={50} outerRadius={85} paddingAngle={2}>
                  {cats.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => inr(Number(v))} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

const Empty = () => <p className="grid h-64 place-items-center text-sm text-slate-400">No transactions yet this month</p>;
