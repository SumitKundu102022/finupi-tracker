import { useState } from 'react';
import { motion } from 'framer-motion';
import { api } from '../lib/api';
import { tactileProps } from '../lib/motion';
import type { TxnPage } from '../lib/types';
import AnimatedModal from './AnimatedModal';

interface Props {
  autoRefresh: boolean;
  onToggleAutoRefresh: (v: boolean) => void;
  scopeToMonth: boolean;
  onToggleScopeToMonth: (v: boolean) => void;
  selectedMonth: string;
  timezone: string;
  dismissible?: boolean;
  deleteError?: string | null;
  onRequestDeleteAccount: () => void;
  onClose: () => void;
}

export default function SettingsModal({
  autoRefresh,
  onToggleAutoRefresh,
  scopeToMonth,
  onToggleScopeToMonth,
  selectedMonth,
  timezone,
  dismissible = true,
  deleteError,
  onRequestDeleteAccount,
  onClose,
}: Props) {
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  async function exportCsv() {
    setExporting(true);
    setExportMsg(null);
    try {
      const q = scopeToMonth ? `?month=${encodeURIComponent(selectedMonth)}&limit=200` : '?limit=200';
      const data = await api<TxnPage>(`/transactions${q}`);
      const headers = ['Date', 'Time', 'Description', 'Category', 'Type', 'Amount', 'Source'];
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        headers.join(','),
        ...data.transactions.map((t) =>
          [t.date, t.time, t.description, t.category, t.transaction_type, t.amount.toFixed(2), t.source_app]
            .map(esc)
            .join(',')
        ),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `findos-transactions-${scopeToMonth ? selectedMonth : 'recent'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setExportMsg(`Exported ${data.transactions.length} transactions.`);
    } catch (e) {
      setExportMsg((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <AnimatedModal dismissible={dismissible} onClose={onClose}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F8FAFC]">Settings</h2>
            <p className="text-sm text-[#94A3B8]">Dashboard sync behavior, filters, and data export.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#18212E] hover:text-[#F8FAFC]" aria-label="Close">✕</button>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#1F2A38] bg-[#0F1620] p-3">
          <div>
            <p className="text-sm font-medium text-[#F8FAFC]">Live auto-refresh (10s)</p>
            <p className="text-xs text-[#94A3B8]">Automatically fetch new phone payments while this tab is open.</p>
          </div>
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#10B981]"
            checked={autoRefresh}
            onChange={(e) => onToggleAutoRefresh(e.target.checked)}
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#1F2A38] bg-[#0F1620] p-3">
          <div>
            <p className="text-sm font-medium text-[#F8FAFC]">Filter table by selected month</p>
            <p className="text-xs text-[#94A3B8]">Keep the transaction table aligned with the top Month Switcher.</p>
          </div>
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#10B981]"
            checked={scopeToMonth}
            onChange={(e) => onToggleScopeToMonth(e.target.checked)}
          />
        </label>

        <div className="flex items-center justify-between rounded-xl border border-[#1F2A38] bg-[#0F1620] p-3">
          <div>
            <p className="text-sm font-medium text-[#F8FAFC]">Server timezone</p>
            <p className="text-xs text-[#94A3B8]">Used for day, week, and month boundaries.</p>
          </div>
          <span className="rounded-lg border border-[#243142] bg-[#18212E] px-2.5 py-1 font-mono text-xs text-[#CBD5E1]">{timezone}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2A38] pt-3">
          <motion.button type="button" onClick={exportCsv} disabled={exporting} className="btn-ghost text-xs" {...tactileProps(exporting)}>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </motion.button>
          <motion.button
            type="button"
            onClick={onRequestDeleteAccount}
            className="btn-ghost border-[#4C1D24] bg-[#2A161B]/70 text-xs text-[#F87171] hover:border-[#7F1D1D] hover:bg-[#3A1C23]"
            {...tactileProps()}
          >
            Delete Account
          </motion.button>
          <motion.button type="button" onClick={onClose} className="btn-primary text-xs" {...tactileProps()}>Done</motion.button>
        </div>
        {deleteError && <p role="alert" className="text-xs text-[#F87171]">{deleteError}</p>}
        {exportMsg && <p className="text-xs text-[#94A3B8]">{exportMsg}</p>}
    </AnimatedModal>
  );
}
