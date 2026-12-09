import { useState, type FormEvent } from 'react';
import { ApiError, post } from '../lib/api';

const CATEGORIES = ['General', 'Bug', 'Missing Bank/UPI Format', 'Feature Request'] as const;

export default function FeedbackModal({ onClose }: { onClose: () => void }) {
  const [category, setCategory] = useState<string>('General');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await post('/feedback', { category, message });
      setSent(true);
      setMessage('');
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.details?.join(', ') || apiErr.message || 'Failed to send feedback');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 px-4" role="dialog" aria-modal="true" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="card w-full max-w-md space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Send feedback</h2>
            <p className="text-sm text-slate-500">Share bugs, feature ideas, or unparsed bank SMS templates.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">✕</button>
        </div>

        <label className="block text-sm font-medium text-slate-700">Topic
          <select className="input mt-1 font-normal" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>

        <label className="block text-sm font-medium text-slate-700">Message
          <textarea
            className="input mt-1 h-28 font-normal"
            placeholder="Describe what happened or suggest an improvement (please mask personal A/c numbers)..."
            required
            minLength={5}
            maxLength={2000}
            value={message}
            onChange={(e) => { setMessage(e.target.value); setSent(false); }}
          />
        </label>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {sent && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Thank you! Your feedback has been recorded.</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
          <button className="btn-primary" disabled={busy || message.trim().length < 5}>
            {busy ? 'Sending…' : 'Submit feedback'}
          </button>
        </div>
      </form>
    </div>
  );
}
