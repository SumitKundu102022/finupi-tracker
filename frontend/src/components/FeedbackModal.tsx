import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ApiError, post } from '../lib/api';
import { tactileProps } from '../lib/motion';
import AnimatedModal from './AnimatedModal';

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
    <AnimatedModal onClose={onClose} busy={busy} onSubmit={submit}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F8FAFC]">Send feedback</h2>
            <p className="text-sm text-[#94A3B8]">Share bugs, feature ideas, or unparsed bank SMS templates.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#18212E] hover:text-[#F8FAFC]" aria-label="Close">✕</button>
        </div>

        <label className="block text-sm font-medium text-[#CBD5E1]">Topic
          <select className="input mt-1 font-normal" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>

        <label className="block text-sm font-medium text-[#CBD5E1]">Message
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

        {error && <p role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]">{error}</p>}
        {sent && <p className="rounded-lg border border-[#124E3B] bg-[#0E2E24] px-3 py-2 text-sm text-[#10B981]">Thank you! Your feedback has been recorded.</p>}

        <div className="flex justify-end gap-2">
          <motion.button type="button" className="btn-ghost" onClick={onClose} {...tactileProps()}>Close</motion.button>
          <motion.button className="btn-primary" disabled={busy || message.trim().length < 5} {...tactileProps(busy || message.trim().length < 5)}>
            {busy ? 'Sending…' : 'Submit feedback'}
          </motion.button>
        </div>
    </AnimatedModal>
  );
}
