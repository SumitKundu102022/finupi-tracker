import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { post, ApiError } from '../lib/api';
import { monthLabel } from '../lib/format';
import { tactileProps } from '../lib/motion';
import AnimatedModal from './AnimatedModal';

interface Props {
  monthYear: string;
  initial?: { starting_balance: number; weekly_margin_amount: number };
  dismissible?: boolean;
  onClose?: () => void;
  onSaved: () => void;
}

export default function MonthlySetupModal({ monthYear, initial, dismissible, onClose, onSaved }: Props) {
  const [balance, setBalance] = useState(initial ? String(initial.starting_balance) : '');
  const [margin, setMargin] = useState(initial ? String(initial.weekly_margin_amount) : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await post('/config', {
        month_year: monthYear,
        starting_balance: Number(balance),
        weekly_margin_amount: Number(margin),
      });
      onSaved();
    } catch (err) {
      setError((err as ApiError).details?.join(', ') || (err as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <AnimatedModal dismissible={Boolean(dismissible)} onClose={onClose} busy={busy} onSubmit={submit}>
        <div>
          <h2 className="text-lg font-semibold text-[#F8FAFC]">{initial ? 'Edit' : 'Set up'} {monthLabel(monthYear)}</h2>
          <p className="text-sm text-[#94A3B8]">
            {initial
              ? 'Changing these recalculates this month’s balance from your recorded transactions.'
              : 'Enter your opening numbers for this month. Transactions will update them automatically.'}
          </p>
        </div>
        <label className="block text-sm text-[#CBD5E1]">Starting net account balance (₹)
          <input className="input mt-1" type="number" step="0.01" inputMode="decimal" required value={balance} onChange={(e) => setBalance(e.target.value)} />
        </label>
        <label className="block text-sm text-[#CBD5E1]">Weekly margin amount (₹)
          <input className="input mt-1" type="number" step="0.01" min="0" inputMode="decimal" required value={margin} onChange={(e) => setMargin(e.target.value)} />
          <span className="text-xs text-[#64748B]">The most you plan to spend in a Monday–Sunday week.</span>
        </label>
        {error && <p role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]">{error}</p>}
        <div className="flex justify-end gap-2">
          {dismissible && <motion.button type="button" className="btn-ghost" onClick={onClose} {...tactileProps()}>Cancel</motion.button>}
          <motion.button className="btn-primary" disabled={busy} {...tactileProps(busy)}>{busy ? 'Saving…' : 'Save'}</motion.button>
        </div>
    </AnimatedModal>
  );
}
