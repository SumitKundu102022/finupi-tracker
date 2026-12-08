import { useEffect, useState } from 'react';
import { api, del, patch } from '../lib/api';
import { inr } from '../lib/format';
import type { Txn, TxnPage } from '../lib/types';

const BADGE: Record<string, string> = {
  Food: 'bg-orange-50 text-orange-700',
  Travel: 'bg-sky-50 text-sky-700',
  Bills: 'bg-violet-50 text-violet-700',
  Shopping: 'bg-pink-50 text-pink-700',
  Transfers: 'bg-slate-100 text-slate-700',
  Income: 'bg-emerald-50 text-emerald-700',
  Other: 'bg-slate-100 text-slate-600',
};

const LIMIT = 15;

export default function TransactionsTable({ refreshKey, onChanged }: { refreshKey: number; onChanged?: () => void }) {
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => setDebouncedQ(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [debouncedQ, from, to, category, type]);

  useEffect(() => {
    const p = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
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
  }, [debouncedQ, from, to, category, type, page, refreshKey]);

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

  async function removeTxn(id: string) {
    if (!confirm('Delete this transaction? Monthly totals and charts will update automatically.')) return;
    setBusyId(id);
    setError(null);
    try {
      await del(`/transactions/${id}`);
      if (data && data.transactions.length === 1 && page > 1) setPage((p) => p - 1);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const reset = () => { setQ(''); setFrom(''); setTo(''); setCategory(''); setType(''); };

  return (
    <div className="card">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="min-w-[180px] flex-1 text-xs text-slate-500">Search
          <input className="input mt-1" placeholder="Merchant or person" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="text-xs text-slate-500">From
          <input className="input mt-1" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-xs text-slate-500">To
          <input className="input mt-1" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="text-xs text-slate-500">Category
          <select className="input mt-1" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">Type
          <select className="input mt-1" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All</option>
            <option value="CREDITED">Credited</option>
            <option value="DEBITED">Debited</option>
          </select>
        </label>
        <button className="btn-ghost" onClick={reset}>Clear</button>
      </div>

      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Date</th>
              <th className="py-2 pr-4 font-medium">Time</th>
              <th className="py-2 pr-4 font-medium">Description</th>
              <th className="py-2 pr-4 font-medium">Category</th>
              <th className="py-2 pr-4 text-right font-medium">Amount</th>
              <th className="py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data?.transactions.map((t) => {
              const credit = t.transaction_type === 'CREDITED';
              const isBusy = busyId === t.id;
              const isEditing = editingId === t.id;
              const categoryChoices = categories.includes(t.category) ? categories : [t.category, ...categories];
              return (
                <tr key={t.id} className="border-b border-slate-100 last:border-0">
                  <td className="whitespace-nowrap py-2.5 pr-4 tabular-nums">{t.date}</td>
                  <td className="whitespace-nowrap py-2.5 pr-4 tabular-nums text-slate-500">{t.time}</td>
                  <td className="max-w-[280px] py-2.5 pr-4">
                    {isEditing ? (
                      <form
                        className="flex items-center gap-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftDesc.trim()) updateTxn(t.id, { description: draftDesc.trim() });
                        }}
                      >
                        <input
                          className="input py-1 text-xs"
                          value={draftDesc}
                          maxLength={120}
                          autoFocus
                          onChange={(e) => setDraftDesc(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') setEditingId(null); }}
                        />
                        <button type="submit" disabled={isBusy || !draftDesc.trim()} className="text-xs font-medium text-indigo-600 hover:underline">
                          Save
                        </button>
                        <button type="button" onClick={() => setEditingId(null)} className="text-xs text-slate-400 hover:text-slate-600">
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div>
                        <div className="truncate" title={t.description}>{t.description}</div>
                        <div className="text-[11px] text-slate-400">{t.source_app}</div>
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      aria-label={`Category for ${t.description}`}
                      disabled={isBusy}
                      value={t.category}
                      onChange={(e) => updateTxn(t.id, { category: e.target.value })}
                      className={`cursor-pointer rounded-full border-0 px-2.5 py-0.5 text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-300 ${BADGE[t.category] ?? BADGE.Other}`}
                    >
                      {categoryChoices.map((c) => <option key={c} value={c} className="bg-white text-slate-800">{c}</option>)}
                    </select>
                  </td>
                  <td className={`whitespace-nowrap py-2.5 pr-4 text-right font-medium tabular-nums ${credit ? 'text-emerald-600' : 'text-red-600'}`}>
                    {credit ? '+' : '-'}{inr(t.amount)}
                    <span className="ml-2 text-xs font-normal">{credit ? 'Credited' : 'Debited'}</span>
                  </td>
                  <td className="whitespace-nowrap py-2.5 text-right text-xs">
                    {!isEditing && (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => { setEditingId(t.id); setDraftDesc(t.description); }}
                          className="text-slate-500 hover:text-indigo-600 disabled:opacity-40"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => removeTxn(t.id)}
                          className="text-slate-400 hover:text-red-600 disabled:opacity-40"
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
              <tr><td colSpan={6} className="py-10 text-center text-slate-400">
                No transactions found. They appear here automatically when a payment notification arrives.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
        <span>{data ? `${data.total} transaction${data.total === 1 ? '' : 's'}` : 'Loading…'}</span>
        <div className="flex items-center gap-2">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className="btn-ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      </div>
    </div>
  );
}
