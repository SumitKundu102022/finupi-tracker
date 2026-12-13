import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api, del, patch } from '../lib/api';
import { inr, monthLabel, time12h } from '../lib/format';
import {
  SNAPPY_SPRING,
  fadeInUp,
  fastStaggerContainer,
  skeletonCrossfade,
  staggerItem,
  tactileProps,
} from '../lib/motion';
import {
  DESKTOP_PAGE_SIZE,
  MOBILE_BREAKPOINT_QUERY,
  MOBILE_PAGE_SIZE,
  getPaginationMeta,
  getResponsivePageSize,
  pageSizeForWidth,
} from '../lib/pagination';
import type { Txn, TxnPage } from '../lib/types';
import CustomSelect, { type SelectOption } from './CustomSelect';
import DatePicker from './DatePicker';
import ConfirmModal from './ConfirmModal';
import { TransactionsSkeleton } from './Skeleton';

const BADGE: Record<string, string> = {
  Food: 'bg-[#282112] text-[#F59E0B] ring-1 ring-inset ring-[#523C14]',
  Travel: 'bg-sky-500/15 text-sky-300 ring-1 ring-inset ring-sky-400/25',
  Bills: 'bg-violet-500/15 text-violet-300 ring-1 ring-inset ring-violet-400/25',
  Shopping: 'bg-pink-500/15 text-pink-300 ring-1 ring-inset ring-pink-400/25',
  Transfers: 'bg-[#18212E] text-[#CBD5E1] ring-1 ring-inset ring-[#243142]',
  Income: 'bg-[#0E2E24] text-[#10B981] ring-1 ring-inset ring-[#124E3B]',
  Other: 'bg-[#18212E] text-[#94A3B8] ring-1 ring-inset ring-[#243142]',
};

const DOT: Record<string, string> = {
  Food: 'bg-amber-400',
  Travel: 'bg-sky-400',
  Bills: 'bg-violet-400',
  Shopping: 'bg-pink-400',
  Transfers: 'bg-slate-400',
  Income: 'bg-emerald-400',
  Other: 'bg-slate-500',
};

const TYPE_OPTIONS: SelectOption[] = [
  { value: '', label: 'All types' },
  { value: 'CREDITED', label: 'Credited', dotClass: 'bg-emerald-400' },
  { value: 'DEBITED', label: 'Debited', dotClass: 'bg-rose-400' },
];

export default function TransactionsTable({ refreshKey, monthFilter, onChanged }: { refreshKey: number; monthFilter?: string; onChanged?: () => void }) {
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const [pageSize, setPageSize] = useState<number>(getResponsivePageSize);
  const [currentPage, setCurrentPage] = useState(1);
  const [data, setData] = useState<TxnPage | null>(null);
  const [loadedQueryKey, setLoadedQueryKey] = useState('initial');
  const [isFetching, setIsFetching] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftDesc, setDraftDesc] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Txn | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const mql = typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_BREAKPOINT_QUERY) : null;
    const syncPageSize = () => {
      const next = mql ? (mql.matches ? MOBILE_PAGE_SIZE : DESKTOP_PAGE_SIZE) : pageSizeForWidth(window.innerWidth);
      setPageSize((prev) => (prev === next ? prev : next));
    };
    syncPageSize();

    window.addEventListener('resize', syncPageSize);
    if (mql && typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', syncPageSize);
      return () => {
        window.removeEventListener('resize', syncPageSize);
        mql.removeEventListener('change', syncPageSize);
      };
    }
    if (mql && typeof mql.addListener === 'function') {
      mql.addListener(syncPageSize);
      return () => {
        window.removeEventListener('resize', syncPageSize);
        mql.removeListener(syncPageSize);
      };
    }
    return () => window.removeEventListener('resize', syncPageSize);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setCurrentPage(1);
  }, [monthFilter]);

  const totalItems = data?.total ?? 0;
  const rawTotalPages = data ? Math.max(1, Math.ceil(totalItems / pageSize)) : Math.max(1, currentPage);
  const effectivePage = data ? Math.min(currentPage, rawTotalPages) : currentPage;

  useEffect(() => {
    if (data && currentPage > rawTotalPages) {
      setCurrentPage(rawTotalPages);
    }
  }, [data, currentPage, rawTotalPages]);

  const queryKey = `${effectivePage}-${category}-${debouncedQ}-${from}-${to}-${type}-${monthFilter ?? ''}`;

  useEffect(() => {
    const p = new URLSearchParams({ page: String(effectivePage), limit: String(pageSize) });
    if (monthFilter) p.set('month', monthFilter);
    if (debouncedQ) p.set('q', debouncedQ);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (category) p.set('category', category);
    if (type) p.set('type', type);
    let cancelled = false;
    setIsFetching(true);
    api<TxnPage>(`/transactions?${p}`)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setLoadedQueryKey(queryKey);
        setError(null);
      })
      .catch((e: Error) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setIsFetching(false); });
    return () => { cancelled = true; };
  }, [debouncedQ, from, to, category, type, monthFilter, effectivePage, pageSize, refreshKey, queryKey]);

  useEffect(() => {
    api<{ categories: string[] }>('/transactions/categories').then((d) => setCategories(d.categories)).catch(() => {});
  }, [refreshKey]);

  async function updateTxn(id: string, body: { category?: string; description?: string }) {
    setBusyId(id);
    setError(null);
    try {
      const { transaction } = await patch<{ transaction: Txn }>(`/transactions/${id}`, body);
      setData((prev) => prev
        ? { ...prev, transactions: prev.transactions.map((t) => (t.id === id ? transaction : t)) }
        : prev);
      setEditingId(null);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemoveTxn() {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setBusyId(id);
    setError(null);
    try {
      await del(`/transactions/${id}`);
      if (data && data.transactions.length === 1 && effectivePage > 1) setCurrentPage((p) => Math.max(1, p - 1));
      setPendingDelete(null);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
      setPendingDelete(null);
    } finally {
      setBusyId(null);
    }
  }

  const categoryFilterOptions = useMemo<SelectOption[]>(() => [
    { value: '', label: 'All categories' },
    ...categories.map((c) => ({ value: c, label: c, dotClass: DOT[c] ?? DOT.Other })),
  ], [categories]);

  const meta = getPaginationMeta(totalItems, effectivePage, pageSize);
  const paginatedTransactions = (data?.transactions ?? []).slice(0, pageSize);
  const hasFilters = Boolean(q || from || to || category || type);
  const isInitialLoading = !data && !error;
  const reset = () => {
    setQ('');
    setDebouncedQ('');
    setFrom('');
    setTo('');
    setCategory('');
    setType('');
    setCurrentPage(1);
  };

  return (
    <AnimatePresence mode="wait">
      {isInitialLoading ? (
        <motion.div
          key={`txn-skeleton-${pageSize}`}
          variants={skeletonCrossfade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          <TransactionsSkeleton rowCount={pageSize} />
        </motion.div>
      ) : (
        <motion.div
          key="txn-content"
          variants={fadeInUp}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="card-dark space-y-4"
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Transactions</h2>
              {monthFilter && (
                <span className="rounded-full border border-[#124E3B] bg-[#0E2E24] px-2.5 py-0.5 text-xs font-medium text-[#10B981]">
                  {monthLabel(monthFilter)}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-xs font-medium text-[#94A3B8] tabular-nums">
              {isFetching && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" aria-hidden="true" />}
              {data ? `${data.total} ${data.total === 1 ? 'entry' : 'entries'}` : 'Loading…'}
            </span>
          </div>

      {/* Custom Filter Toolbar */}
      <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          {/* Search Input */}
          <div className="lg:col-span-4">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Search
            </label>
            <div className="relative">
              <svg viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" aria-hidden="true">
                <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
              </svg>
              <input
                className="h-10 w-full rounded-xl border border-[#243142] bg-[#131A24] pl-9 pr-8 text-sm text-[#F8FAFC] outline-none transition placeholder:text-[#64748B] hover:border-[#334155] focus:border-[#10B981] focus:ring-4 focus:ring-[#10B981]/15"
                placeholder="Merchant, VPA, or person…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {q && (
                <button
                  type="button"
                  onClick={() => { setQ(''); setDebouncedQ(''); setCurrentPage(1); }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#64748B] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                    <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {/* Custom From Date Picker */}
          <div className="lg:col-span-2">
            <DatePicker
              label="From Date"
              value={from}
              placeholder="Start date"
              max={to || undefined}
              onChange={(val) => { setFrom(val); setCurrentPage(1); }}
            />
          </div>

          {/* Custom To Date Picker */}
          <div className="lg:col-span-2">
            <DatePicker
              label="To Date"
              value={to}
              placeholder="End date"
              min={from || undefined}
              align="right"
              onChange={(val) => { setTo(val); setCurrentPage(1); }}
            />
          </div>

          {/* Custom Category Dropdown */}
          <div className="lg:col-span-2">
            <CustomSelect
              label="Category"
              value={category}
              options={categoryFilterOptions}
              onChange={(val) => { setCategory(val); setCurrentPage(1); }}
            />
          </div>

          {/* Custom Type Dropdown + Reset Button */}
          <div className="flex items-end gap-2 lg:col-span-2">
            <div className="min-w-0 flex-1">
              <CustomSelect
                label="Type"
                value={type}
                options={TYPE_OPTIONS}
                onChange={(val) => { setType(val); setCurrentPage(1); }}
              />
            </div>
            <motion.button
              type="button"
              onClick={reset}
              disabled={!hasFilters}
              title="Reset all filters"
              {...tactileProps(!hasFilters)}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-[#243142] bg-[#161E29] px-3 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#1E293B] hover:text-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Reset
            </motion.button>
          </div>
        </div>

        {/* Shared-Element Category Quick-Filter Pills */}
        {categoryFilterOptions.length > 1 && (
          <div
            role="tablist"
            aria-label="Quick category filter"
            className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-[#1F2A38] pt-3 pb-0.5"
          >
            {categoryFilterOptions.map((opt) => {
              const active = category === opt.value;
              return (
                <button
                  key={opt.value || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setCategory(opt.value); setCurrentPage(1); }}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors ${
                    active ? 'font-semibold text-[#052E16]' : 'font-medium text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeFilterPill"
                      transition={SNAPPY_SPRING}
                      className="absolute inset-0 rounded-full bg-[#10B981] shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {opt.dotClass && (
                      <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#052E16]' : opt.dotClass}`} />
                    )}
                    <span>{opt.label === 'All categories' ? 'All' : opt.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && <p role="alert" className="rounded-xl border border-[#4C1D24] bg-[#2A161B] px-3.5 py-2.5 text-sm text-[#F87171]">{error}</p>}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#1F2A38]">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-[#1F2A38] bg-[#0F1620] text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            <tr>
              <th className="py-3 pl-4 pr-3">Date</th>
              <th className="py-3 pr-3">Time</th>
              <th className="py-3 pr-4">Description</th>
              <th className="py-3 pr-4">Category</th>
              <th className="py-3 pr-4 text-right">Amount</th>
              <th className="py-3 pl-2 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <AnimatePresence mode="wait">
            <motion.tbody
              key={loadedQueryKey}
              variants={fastStaggerContainer}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="divide-y divide-[#1F2A38] bg-[#131A24]"
            >
              {paginatedTransactions.map((t) => {
                const credit = t.transaction_type === 'CREDITED';
                const isBusy = busyId === t.id;
                const isEditing = editingId === t.id;
                const categoryChoices = (categories.includes(t.category) ? categories : [t.category, ...categories])
                  .map((c) => ({ value: c, label: c, dotClass: DOT[c] ?? DOT.Other }));
                return (
                  <motion.tr
                    key={t.id}
                    variants={staggerItem}
                    className="transition-colors hover:bg-[#18212E]/70"
                  >
                  <td className="whitespace-nowrap py-3 pl-4 pr-3 font-medium text-[#CBD5E1] tabular-nums">{t.date}</td>
                  <td className="whitespace-nowrap py-3 pr-3 text-xs text-[#64748B] tabular-nums">{time12h(t.time)}</td>
                  <td className="max-w-[290px] py-3 pr-4">
                    {isEditing ? (
                      <form
                        className="flex items-center gap-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftDesc.trim()) updateTxn(t.id, { description: draftDesc.trim() });
                        }}
                      >
                        <input
                          className="h-8 w-full rounded-lg border border-[#10B981] bg-[#0F1620] px-2.5 text-xs text-[#F8FAFC] outline-none ring-2 ring-[#10B981]/20"
                          value={draftDesc}
                          maxLength={120}
                          autoFocus
                          onChange={(e) => setDraftDesc(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') setEditingId(null); }}
                        />
                        <button
                          type="submit"
                          disabled={isBusy || !draftDesc.trim()}
                          className="rounded-lg bg-[#10B981] px-2.5 py-1 text-xs font-semibold text-[#052E16] transition hover:bg-[#34D399] disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-[#243142] bg-[#161E29] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] transition hover:bg-[#1E293B]"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="truncate font-medium text-[#F8FAFC]" title={t.description}>{t.description}</div>
                        <span className="inline-flex items-center rounded-md border border-[#243142] bg-[#18212E] px-1.5 py-0.5 text-[10px] font-medium text-[#94A3B8]">
                          {t.source_app}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <CustomSelect
                      variant="pill"
                      ariaLabel={`Category for ${t.description}`}
                      disabled={isBusy}
                      value={t.category}
                      options={categoryChoices}
                      pillClassName={BADGE[t.category] ?? BADGE.Other}
                      onChange={(val) => updateTxn(t.id, { category: val })}
                    />
                  </td>
                  <td className={`whitespace-nowrap py-3 pr-4 text-right font-semibold tabular-nums ${credit ? 'text-[#10B981]' : 'text-[#F87171]'}`}>
                    <span>{credit ? '+' : '-'}{inr(t.amount)}</span>
                    <span className={`ml-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${credit ? 'bg-[#0E2E24] text-[#10B981]' : 'bg-[#2A161B] text-[#F87171]'}`}>
                      {credit ? 'Credited' : 'Debited'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right text-xs">
                    {!isEditing && (
                      <div className="inline-flex items-center gap-1">
                        <motion.button
                          type="button"
                          disabled={isBusy}
                          onClick={() => { setEditingId(t.id); setDraftDesc(t.description); }}
                          {...tactileProps(isBusy)}
                          className="rounded-lg px-2.5 py-1 font-medium text-[#94A3B8] transition-colors hover:bg-[#0E2E24] hover:text-[#10B981] disabled:opacity-40"
                        >
                          Edit
                        </motion.button>
                        <motion.button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPendingDelete(t)}
                          {...tactileProps(isBusy)}
                          className="rounded-lg px-2.5 py-1 font-medium text-[#94A3B8] transition-colors hover:bg-[#2A161B] hover:text-[#F87171] disabled:opacity-40"
                        >
                          Delete
                        </motion.button>
                      </div>
                    )}
                  </td>
                </motion.tr>
              );
            })}
            {data && data.transactions.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center">
                  <p className="text-sm font-medium text-[#CBD5E1]">No matching transactions found</p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {hasFilters
                      ? 'Try adjusting or resetting your search and date filters.'
                      : 'Transactions appear automatically when FinDos forwards a UPI or bank SMS notification.'}
                  </p>
                  {hasFilters && (
                    <motion.button
                      type="button"
                      onClick={reset}
                      {...tactileProps()}
                      className="mt-3 inline-flex items-center rounded-lg border border-[#243142] bg-[#161E29] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-[#1E293B]"
                    >
                      Reset filters
                    </motion.button>
                  )}
                </td>
              </tr>
            )}
            </motion.tbody>
          </AnimatePresence>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#94A3B8]">
        <span>
          {data
            ? meta.totalItems === 0
              ? 'Showing 0 of 0'
              : `Showing ${meta.start}–${meta.end} of ${meta.totalItems}`
            : 'Loading…'}
        </span>
        <div className="flex items-center gap-2">
          <motion.button
            type="button"
            disabled={!meta.canPrevious}
            onClick={() => setCurrentPage((p) => Math.max(1, Math.min(meta.totalPages, p) - 1))}
            {...tactileProps(!meta.canPrevious)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#243142] bg-[#161E29] px-3 font-medium text-[#F8FAFC] transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-50"
          >
            ← Previous
          </motion.button>
          <span className="rounded-lg border border-[#1F2A38] bg-[#18212E] px-2.5 py-1 font-medium text-[#CBD5E1] tabular-nums">
            Page {meta.currentPage} of {meta.totalPages}
          </span>
          <motion.button
            type="button"
            disabled={!meta.canNext}
            onClick={() => setCurrentPage((p) => Math.min(meta.totalPages, p + 1))}
            {...tactileProps(!meta.canNext)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#243142] bg-[#161E29] px-3 font-medium text-[#F8FAFC] transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next →
          </motion.button>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        tone="danger"
        title="Delete transaction?"
        message="This transaction will be permanently deleted, and your monthly totals and charts will recalculate automatically."
        confirmLabel="Delete transaction"
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onConfirm={confirmRemoveTxn}
        onCancel={() => setPendingDelete(null)}
      />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
