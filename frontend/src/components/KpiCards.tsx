import { motion } from 'framer-motion';
import type { Dashboard } from '../lib/types';
import { inr } from '../lib/format';
import { EASE_OUT, SNAPPY_SPRING, staggerContainer, staggerItem, tactileProps } from '../lib/motion';

const stateStyles = {
  ok: {
    iconWrap: 'bg-[#10B981] text-[#052E16] ring-4 ring-[#10B981]/20',
    bar: 'bg-[#10B981] bg-stripes',
    text: 'text-[#F8FAFC]',
    chip: 'border-[#124E3B] bg-[#0E2E24] text-[#10B981]',
    label: 'On track',
  },
  warning: {
    iconWrap: 'bg-[#F59E0B] text-[#052E16] ring-4 ring-[#F59E0B]/20',
    bar: 'bg-[#F59E0B] bg-stripes',
    text: 'text-[#F59E0B]',
    chip: 'border-[#523C14] bg-[#282112] text-[#F59E0B]',
    label: 'Nearing limit',
  },
  exceeded: {
    iconWrap: 'bg-[#EF4444] text-white ring-4 ring-[#EF4444]/20',
    bar: 'bg-[#EF4444] bg-stripes',
    text: 'text-[#F87171]',
    chip: 'border-[#4C1D24] bg-[#2A161B] text-[#F87171]',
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
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* 1. Net Account Balance */}
      <motion.div
        variants={staggerItem}
        whileHover={{ y: -2 }}
        transition={SNAPPY_SPRING}
        className="card-dark flex flex-col justify-between gap-4 transition-colors hover:border-[#2C3C52]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#10B981] text-[#052E16] ring-4 ring-[#10B981]/20">
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M2.5 5.5A2.5 2.5 0 015 3h10a2.5 2.5 0 012.5 2.5v1.25a.75.75 0 01-.75.75H14a2 2 0 100 4h2.75a.75.75 0 01.75.75V14.5A2.5 2.5 0 0115 17H5a2.5 2.5 0 01-2.5-2.5v-9z" />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-[#CBD5E1]">
              Net Account
              <br />
              Balance
            </p>
          </div>
          <ArrowButton onClick={onJumpTransactions} label="View transactions" />
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <p
            className={`text-2xl font-bold tracking-tight tabular-nums sm:text-[26px] ${kpis.net_account_balance < 0 ? 'text-[#F87171]' : 'text-[#F8FAFC]'}`}
          >
            {inr(kpis.net_account_balance)}
          </p>
          {startingBalance !== 0 && (
            <span
              className={`text-xs font-semibold tabular-nums ${netDelta >= 0 ? 'text-[#10B981]' : 'text-[#F87171]'}`}
            >
              {netDelta >= 0 ? '↑' : '↓'} {inr(Math.abs(netDelta))}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="truncate text-xs text-[#94A3B8]">
            Opening {inr(startingBalance)}
          </span>
          <span className="shrink-0 rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-[11px] font-medium text-[#94A3B8]">
            Monthly
          </span>
        </div>
      </motion.div>

      {/* 2. Total Credited */}
      <motion.div
        variants={staggerItem}
        whileHover={{ y: -2 }}
        transition={SNAPPY_SPRING}
        className="card-dark flex flex-col justify-between gap-4 transition-colors hover:border-[#2C3C52]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-500 text-white ring-4 ring-blue-500/20">
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 3a.75.75 0 01.75.75v8.69l3.22-3.22a.75.75 0 111.06 1.06l-4.5 4.5a.75.75 0 01-1.06 0l-4.5-4.5a.75.75 0 111.06-1.06l3.22 3.22V3.75A.75.75 0 0110 3z"
                  clipRule="evenodd"
                />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-[#CBD5E1]">
              Total
              <br />
              Credited
            </p>
          </div>
          <ArrowButton
            onClick={onJumpTransactions}
            label="View credited transactions"
          />
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <p className="text-2xl font-bold tracking-tight text-[#F8FAFC] tabular-nums sm:text-[26px]">
            {inr(kpis.total_credited)}
          </p>
          <span className="text-xs font-semibold text-[#10B981]">
            ↑ Inflow
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-[#94A3B8]">Money received</span>
          <span className="shrink-0 rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-[11px] font-medium text-[#94A3B8]">
            Monthly
          </span>
        </div>
      </motion.div>

      {/* 3. Total Expenses */}
      <motion.div
        variants={staggerItem}
        whileHover={{ y: -2 }}
        transition={SNAPPY_SPRING}
        className="card-dark flex flex-col justify-between gap-4 transition-colors hover:border-[#2C3C52]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pink-500 text-white ring-4 ring-pink-500/20">
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 17a.75.75 0 01-.75-.75V7.56l-3.22 3.22a.75.75 0 11-1.06-1.06l4.5-4.5a.75.75 0 011.06 0l4.5 4.5a.75.75 0 01-1.06 1.06l-3.22-3.22v8.69A.75.75 0 0110 17z"
                  clipRule="evenodd"
                />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-[#CBD5E1]">
              Total
              <br />
              Expenses
            </p>
          </div>
          <ArrowButton onClick={onJumpTransactions} label="View expenses" />
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <p className="text-2xl font-bold tracking-tight text-[#F8FAFC] tabular-nums sm:text-[26px]">
            {inr(kpis.total_expenses)}
          </p>
          <span className="text-xs font-semibold text-[#F87171]">↓ Outflow</span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-[#94A3B8]">Money spent</span>
          <span className="shrink-0 rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-[11px] font-medium text-[#94A3B8]">
            Monthly
          </span>
        </div>
      </motion.div>

      {/* 4. Weekly Margin Left */}
      <motion.div
        variants={staggerItem}
        whileHover={{ y: -2 }}
        transition={SNAPPY_SPRING}
        className="card-dark flex flex-col justify-between gap-3 transition-colors hover:border-[#2C3C52]"
        aria-live="polite"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${s.iconWrap}`}
            >
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 000-1.5h-3.25V5z"
                  clipRule="evenodd"
                />
              </svg>
            </span>
            <p className="text-xs font-semibold leading-tight text-[#CBD5E1]">
              Weekly
              <br />
              Margin Left
            </p>
          </div>
          <ArrowButton onClick={onOpenMonthSetup} label="Edit weekly limit" />
        </div>

        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <p
              className={`text-2xl font-bold tracking-tight tabular-nums sm:text-[26px] ${s.text}`}
            >
              {inr(w.remaining)}
            </p>
            <span
              className={`text-xs font-semibold tabular-nums ${w.state === 'exceeded' ? 'text-[#F87171]' : w.state === 'warning' ? 'text-[#F59E0B]' : 'text-[#10B981]'}`}
            >
              {w.percent_used}% used
            </span>
          </div>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full border border-[#1F2A38] bg-[#0F1620]">
            <motion.div
              className={`h-full rounded-full ${s.bar}`}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              style={{ width: `${Math.min(100, w.percent_used)}%`, transformOrigin: 'left' }}
            />
          </div>
        </div>

        <div className="flex items-end justify-between gap-2 pt-0.5">
          <p className="text-[11px] leading-snug text-[#94A3B8]">
            {overSpent > 0
              ? `Spent ${inr(overSpent)} more than ${inr(w.weekly_margin_amount)} limit`
              : `${inr(w.spent)} of ${inr(w.weekly_margin_amount)} spent`}
            <span className="block text-[10px] text-[#64748B]">
              {w.week_start} to {w.week_end}
            </span>
          </p>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${s.chip}`}
          >
            {s.label}
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ArrowButton({ onClick, label }: { onClick?: () => void; label: string }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      {...tactileProps()}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#94A3B8] transition-colors hover:border-[#10B981] hover:bg-[#10B981] hover:text-[#052E16]"
    >
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
        <path fillRule="evenodd" d="M5.22 14.78a.75.75 0 001.06 0l7.22-7.22v5.69a.75.75 0 001.5 0v-7.5a.75.75 0 00-.75-.75h-7.5a.75.75 0 000 1.5h5.69l-7.22 7.22a.75.75 0 000 1.06z" clipRule="evenodd" />
      </svg>
    </motion.button>
  );
}
