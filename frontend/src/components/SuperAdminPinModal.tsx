import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ApiError, post } from '../lib/api';
import { tactileProps } from '../lib/motion';
import AnimatedModal from './AnimatedModal';

interface Props {
  onUnlocked: (devToken: string) => void;
  onClose: () => void;
}

export default function SuperAdminPinModal({ onUnlocked, onClose }: Props) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await post<{ ok: boolean; devToken: string }>('/dev/verify-pin', { pin });
      onUnlocked(r.devToken);
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.details?.join(', ') || apiErr.message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatedModal onClose={onClose} busy={busy} onSubmit={submit} panelClassName="card-dark w-full max-w-sm space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#523C14] bg-[#282112] px-2.5 py-0.5 text-xs font-semibold text-[#F59E0B]">
              Super Admin Access
            </div>
            <h2 className="mt-2 text-lg font-semibold text-[#F8FAFC]">Enter Super Admin PIN</h2>
            <p className="text-sm text-[#94A3B8]">Developer Mode &amp; the notification simulator require Super Admin verification.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#18212E] hover:text-[#F8FAFC]" aria-label="Close">✕</button>
        </div>

        <label className="block text-sm font-medium text-[#CBD5E1]">Super Admin PIN
          <input
            className="input mt-1 font-mono tracking-widest"
            type="password"
            inputMode="numeric"
            placeholder="••••••"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            required
            autoFocus
            maxLength={64}
          />
        </label>

        {error && <p role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]">{error}</p>}

        <div className="flex justify-end gap-2">
          <motion.button type="button" className="btn-ghost" onClick={onClose} {...tactileProps()}>Cancel</motion.button>
          <motion.button className="btn-primary" disabled={busy || !pin.trim()} {...tactileProps(busy || !pin.trim())}>
            {busy ? 'Verifying…' : 'Unlock Developer Mode'}
          </motion.button>
        </div>
    </AnimatedModal>
  );
}
