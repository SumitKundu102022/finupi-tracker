import { useEffect, useMemo, useState } from 'react';
import { api, del, patch } from '../lib/api';
import { inr, monthLabel, time12h } from '../lib/format';
import type { Txn, TxnPage } from '../lib/types';
import CustomSelect, { type SelectOption } from './CustomSelect';
import DatePicker from './DatePicker';
import ConfirmModal from './ConfirmModal';

const BADGE: Record<string, string> = {
  Food: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200/70',
  Travel: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200/70',
  Bills: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200/70',
  Shopping: 'bg-pink-50 text-pink-700 ring-1 ring-inset ring-pink-200/70',
  Transfers: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
  Income: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/70',
  Other: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
};

const DOT: Record<string, string> = {
  Food: 'bg-orange-500',
  Travel: 'bg-sky-500',
  Bills: 'bg-violet-500',
  Shopping: 'bg-pink-500',
  Transfers: 'bg-slate-500',
  Income: 'bg-emerald-500',
  Other: 'bg-slate-400',
};

const TYPE_OPTIONS: SelectOption[] = [
  { value: '', label: 'All types' },
  { value: 'CREDITED', label: 'Credited', dotClass: 'bg-emerald-500' },
  { value: 'DEBITED', label: 'Debited', dotClass: 'bg-red-500' },
];

const LIMIT = 15;

export default function TransactionsTable({ refreshKey, monthFilter, onChanged }: { refreshKey: number; monthFilter?: string; onChanged?: () => void }) {
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<TxnPage | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftDesc, setDraftDesc] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Txn | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => setDebouncedQ(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [debouncedQ, from, to, category, type, monthFilter]);

  useEffect(() => {
    const p = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (monthFilter) p.set('month', monthFilter);
    if (debouncedQ) p.set('q', debouncedQ);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (category) p.set('category', category);
    if (type) p.set('type', type);
    let cancelled = false;
    api<TxnPage>(`/transactions?${p}`)
      .then((d) => { if (!cancelled) { setData(d); setError(null); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [debouncedQ, from, to, category, type, monthFilter, page, refreshKey]);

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
      if (data && data.transactions.length === 1 && page > 1) setPage((p) => p - 1);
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

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const hasFilters = Boolean(q || from || to || category || type);
  const reset = () => { setQ(''); setFrom(''); setTo(''); setCategory(''); setType(''); };
  const startRow = data && data.total > 0 ? (page - 1) * data.limit + 1 : 0;
  const endRow = data ? Math.min(page * data.limit, data.total) : 0;

  return (
    <div className="card space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold text-slate-900">Transactions</h2>
          {monthFilter && (
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
              {monthLabel(monthFilter)}
            </span>
          )}
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
          {data ? `${data.total} ${data.total === 1 ? 'entry' : 'entries'}` : 'Loading…'}
        </span>
      </div>

      {/* Custom Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          {/* Search Input */}
          <div className="lg:col-span-4">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Search
            </label>
            <div className="relative">
              <svg viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true">
                <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
              </svg>
              <input
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                placeholder="Merchant, VPA, or person…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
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
              onChange={setFrom}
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
              onChange={setTo}
            />
          </div>

          {/* Custom Category Dropdown */}
          <div className="lg:col-span-2">
            <CustomSelect
              label="Category"
              value={category}
              options={categoryFilterOptions}
              onChange={setCategory}
            />
          </div>

          {/* Custom Type Dropdown + Reset Button */}
          <div className="flex items-end gap-2 lg:col-span-2">
            <div className="min-w-0 flex-1">
              <CustomSelect
                label="Type"
                value={type}
                options={TYPE_OPTIONS}
                onChange={setType}
              />
            </div>
            <button
              type="button"
              onClick={reset}
              disabled={!hasFilters}
              title="Reset all filters"
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-3 pl-4 pr-3">Date</th>
              <th className="py-3 pr-3">Time</th>
              <th className="py-3 pr-4">Description</th>
              <th className="py-3 pr-4">Category</th>
              <th className="py-3 pr-4 text-right">Amount</th>
              <th className="py-3 pl-2 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {data?.transactions.map((t) => {
              const credit = t.transaction_type === 'CREDITED';
              const isBusy = busyId === t.id;
              const isEditing = editingId === t.id;
              const categoryChoices = (categories.includes(t.category) ? categories : [t.category, ...categories])
                .map((c) => ({ value: c, label: c, dotClass: DOT[c] ?? DOT.Other }));
              return (
                <tr key={t.id} className="transition-colors hover:bg-indigo-50/30">
                  <td className="whitespace-nowrap py-3 pl-4 pr-3 font-medium text-slate-700 tabular-nums">{t.date}</td>
                  <td className="whitespace-nowrap py-3 pr-3 text-xs text-slate-500 tabular-nums">{time12h(t.time)}</td>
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
                          className="h-8 w-full rounded-lg border border-indigo-300 bg-white px-2.5 text-xs text-slate-800 outline-none ring-2 ring-indigo-100"
                          value={draftDesc}
                          maxLength={120}
                          autoFocus
                          onChange={(e) => setDraftDesc(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') setEditingId(null); }}
                        />
                        <button
                          type="submit"
                          disabled={isBusy || !draftDesc.trim()}
                          className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="truncate font-medium text-slate-900" title={t.description}>{t.description}</div>
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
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
                  <td className={`whitespace-nowrap py-3 pr-4 text-right font-semibold tabular-nums ${credit ? 'text-emerald-600' : 'text-red-600'}`}>
                    <span>{credit ? '+' : '-'}{inr(t.amount)}</span>
                    <span className={`ml-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${credit ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {credit ? 'Credited' : 'Debited'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right text-xs">
                    {!isEditing && (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => { setEditingId(t.id); setDraftDesc(t.description); }}
                          className="rounded-lg px-2.5 py-1 font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-40"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPendingDelete(t)}
                          className="rounded-lg px-2.5 py-1 font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {data && data.transactions.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center">
                  <p className="text-sm font-medium text-slate-700">No matching transactions found</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {hasFilters
                      ? 'Try adjusting or resetting your search and date filters.'
                      : 'Transactions appear automatically when FinDos forwards a UPI or bank SMS notification.'}
                  </p>
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={reset}
                      className="mt-3 inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
                    >
                      Reset filters
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-500">
        <span>
          {data
            ? data.total > 0
              ? `Showing ${startRow}–${endRow} of ${data.total}`
              : '0 transactions'
            : 'Loading…'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← Previous
          </button>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 tabular-nums">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next →
          </button>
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
    </div>
  );
}
