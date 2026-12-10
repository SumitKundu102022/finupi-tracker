import type { Dashboard } from '../lib/types';
import { inr } from '../lib/format';

const stateStyles = {
  ok: {
    iconWrap: 'bg-emerald-500 ring-4 ring-emerald-100',
    bar: 'bg-emerald-500 bg-stripes',
    text: 'text-slate-900',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    label: 'On track',
  },
  warning: {
    iconWrap: 'bg-amber-500 ring-4 ring-amber-100',
    bar: 'bg-amber-500 bg-stripes',
    text: 'text-amber-700',
    chip: 'bg-amber-50 text-amber-800 border-amber-200/80',
    label: 'Nearing limit',
  },
  exceeded: {
    iconWrap: 'bg-rose-500 ring-4 ring-rose-100',
    bar: 'bg-rose-500 bg-stripes',
    text: 'text-rose-600',
    chip: 'bg-rose-50 text-rose-700 border-rose-200/80',
    label: 'Limit exceeded',
  },
} as const;

interface Props {
  kpis: NonNullable<Dashboard['kpis']>;
  startingBalance?: number;
  onOpenMonthSetup?: () => void;
  onJumpTransactions?: () => void;
}

export default function KpiCards({ kpis, startingBalance = 0, onOpenMonthSetup, onJumpTransactions }: Props) {
  const w = kpis.weekly;
  const s = stateStyles[w.state];
  const overSpent = w.remaining < 0 ? Math.abs(w.remaining) : 0;
  const netDelta = kpis.net_account_balance - startingBalance;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {/* 1. Net Account Balance */}
      <div className="card flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-500 text-white ring-4 ring-emerald-100">
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                <path d="M2.5 5.5A2.5 2.5 0 015 3h10a2.5 2.5 0 012.5 2.5v1.25a.75.75 0 01-.75.75H14a2 2 0 100 4h2.75a.75.75 0 01.75.75V14.5A2.5 2.5 0 0115 17H5a2.5 2.5 0 01-2.5-2.5v-9z" />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-slate-700">
              Net Account<br />Balance
            </p>
          </div>
          <ArrowButton onClick={onJumpTransactions} label="View transactions" />
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-[26px] ${kpis.net_account_balance < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {inr(kpis.net_account_balance)}
          </p>
          {startingBalance !== 0 && (
            <span className={`text-xs font-semibold tabular-nums ${netDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {netDelta >= 0 ? '↑' : '↓'} {inr(Math.abs(netDelta))}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="truncate text-xs text-slate-500">Opening {inr(startingBalance)}</span>
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            Monthly
          </span>
        </div>
      </div>

      {/* 2. Total Credited */}
      <div className="card flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-600 text-white ring-4 ring-blue-100">
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                <path fillRule="evenodd" d="M10 3a.75.75 0 01.75.75v8.69l3.22-3.22a.75.75 0 111.06 1.06l-4.5 4.5a.75.75 0 01-1.06 0l-4.5-4.5a.75.75 0 111.06-1.06l3.22 3.22V3.75A.75.75 0 0110 3z" clipRule="evenodd" />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-slate-700">
              Total<br />Credited
            </p>
          </div>
          <ArrowButton onClick={onJumpTransactions} label="View credited transactions" />
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-[26px]">
            {inr(kpis.total_credited)}
          </p>
          <span className="text-xs font-semibold text-emerald-600">↑ Inflow</span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-slate-500">Money received</span>
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            Monthly
          </span>
        </div>
      </div>

      {/* 3. Total Expenses */}
      <div className="card flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pink-500 text-white ring-4 ring-pink-100">
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                <path fillRule="evenodd" d="M10 17a.75.75 0 01-.75-.75V7.56l-3.22 3.22a.75.75 0 11-1.06-1.06l4.5-4.5a.75.75 0 011.06 0l4.5 4.5a.75.75 0 01-1.06 1.06l-3.22-3.22v8.69A.75.75 0 0110 17z" clipRule="evenodd" />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-slate-700">
              Total<br />Expenses
            </p>
          </div>
          <ArrowButton onClick={onJumpTransactions} label="View expenses" />
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-[26px]">
            {inr(kpis.total_expenses)}
          </p>
          <span className="text-xs font-semibold text-rose-600">↓ Outflow</span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-slate-500">Money spent</span>
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            Monthly
          </span>
        </div>
      </div>

      {/* 4. Weekly Margin Left */}
      <div className="card flex flex-col justify-between gap-3" aria-live="polite">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-white ${s.iconWrap}`}>
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 000-1.5h-3.25V5z" clipRule="evenodd" />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-slate-700">
              Weekly<br />Margin Left
            </p>
          </div>
          <ArrowButton onClick={onOpenMonthSetup} label="Edit weekly limit" />
        </div>

        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-[26px] ${s.text}`}>
              {inr(w.remaining)}
            </p>
            <span className={`text-xs font-semibold tabular-nums ${w.state === 'exceeded' ? 'text-rose-600' : w.state === 'warning' ? 'text-amber-600' : 'text-emerald-600'}`}>
              {w.percent_used}% used
            </span>
          </div>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full rounded-full transition-all ${s.bar}`} style={{ width: `${Math.min(100, w.percent_used)}%` }} />
          </div>
        </div>

        <div className="flex items-end justify-between gap-2 pt-0.5">
          <p className="text-[11px] leading-snug text-slate-500">
            {overSpent > 0
              ? `Spent ${inr(overSpent)} more than ${inr(w.weekly_margin_amount)} limit`
              : `${inr(w.spent)} of ${inr(w.weekly_margin_amount)} spent`}
            <span className="block text-[10px] text-slate-400">{w.week_start} to {w.week_end}</span>
          </p>
          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${s.chip}`}>
            {s.label}
          </span>
        </div>
      </div>
    </div>
  );
}

function ArrowButton({ onClick, label }: { onClick?: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-900 hover:text-white"
    >
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
        <path fillRule="evenodd" d="M5.22 14.78a.75.75 0 001.06 0l7.22-7.22v5.69a.75.75 0 001.5 0v-7.5a.75.75 0 00-.75-.75h-7.5a.75.75 0 000 1.5h5.69l-7.22 7.22a.75.75 0 000 1.06z" clipRule="evenodd" />
      </svg>
    </button>
  );
}
