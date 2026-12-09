import { useState, type FormEvent } from 'react';
import { ApiError, post } from '../lib/api';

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
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 px-4" role="dialog" aria-modal="true" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="card w-full max-w-sm space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              Super Admin Access
            </div>
            <h2 className="mt-2 text-lg font-semibold">Enter Super Admin PIN</h2>
            <p className="text-sm text-slate-500">Developer Mode &amp; the notification simulator require Super Admin verification.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">✕</button>
        </div>

        <label className="block text-sm font-medium text-slate-700">Super Admin PIN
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

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !pin.trim()}>
            {busy ? 'Verifying…' : 'Unlock Developer Mode'}
          </button>
        </div>
      </form>
    </div>
  );
}
