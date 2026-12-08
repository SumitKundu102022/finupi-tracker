import type { Dashboard } from '../lib/types';
import { inr } from '../lib/format';

const stateStyles = {
  ok: { bar: 'bg-emerald-500', text: 'text-emerald-700', chip: 'bg-emerald-50 text-emerald-700', label: 'On track' },
  warning: { bar: 'bg-amber-500', text: 'text-amber-700', chip: 'bg-amber-50 text-amber-700', label: 'Nearing limit' },
  exceeded: { bar: 'bg-red-500', text: 'text-red-700', chip: 'bg-red-50 text-red-700', label: 'Limit exceeded' },
} as const;

export default function KpiCards({ kpis }: { kpis: NonNullable<Dashboard['kpis']> }) {
  const w = kpis.weekly;
  const s = stateStyles[w.state];
  const overSpent = w.remaining < 0 ? Math.abs(w.remaining) : 0;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="card">
        <p className="text-sm text-slate-500">Net account balance</p>
        <p className={`mt-1 text-2xl font-semibold ${kpis.net_account_balance < 0 ? 'text-red-600' : ''}`}>{inr(kpis.net_account_balance)}</p>
      </div>
      <div className="card">
        <p className="text-sm text-slate-500">Total expenses (this month)</p>
        <p className="mt-1 text-2xl font-semibold text-red-600">{inr(kpis.total_expenses)}</p>
      </div>
      <div className="card" aria-live="polite">
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">Weekly margin left</p>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.chip}`}>{s.label}</span>
        </div>
        <p className={`mt-1 text-2xl font-semibold ${s.text}`}>{inr(w.remaining)}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full ${s.bar}`} style={{ width: `${Math.min(100, w.percent_used)}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {overSpent > 0
            ? `Spent ${inr(overSpent)} more than ${inr(w.weekly_margin_amount)} limit`
            : `${inr(w.spent)} of ${inr(w.weekly_margin_amount)} spent`}
          {` · ${w.week_start} to ${w.week_end}`}
        </p>
      </div>
      <div className="card">
        <p className="text-sm text-slate-500">Total credited (this month)</p>
        <p className="mt-1 text-2xl font-semibold text-emerald-600">{inr(kpis.total_credited)}</p>
      </div>
    </div>
  );
}
