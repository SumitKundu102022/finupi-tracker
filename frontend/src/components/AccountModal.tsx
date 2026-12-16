import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';
import { tactileProps } from '../lib/motion';
import AnimatedModal from './AnimatedModal';

export default function AccountModal({ onClose }: { onClose: () => void }) {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (newPassword && newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      await updateProfile({
        name: name.trim(),
        email: email.trim(),
        ...(newPassword ? { currentPassword, newPassword } : {}),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSaved(true);
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.details?.join(', ') || apiErr.message || 'Failed to update account');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatedModal onClose={onClose} busy={busy} onSubmit={submit}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            Edit account details
          </h2>
          <p className="text-sm text-[#94A3B8]">
            You can update your display name or password
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#18212E] hover:text-[#F8FAFC]"
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <label className="block text-sm font-medium text-[#CBD5E1]">
        Name
        <input
          className="input mt-1 font-normal"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
        />
      </label>

      <label className="block text-sm font-medium text-[#CBD5E1]">
        Email
        <input
          className="input mt-1 font-normal text-[#64748B] cursor-not-allowed"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled
          maxLength={254}
        />
      </label>

      <div className="space-y-3 border-t border-[#1F2A38] pt-3">
        <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
          Change password
        </p>
        <label className="block text-sm text-[#CBD5E1]">
          Current password
          <input
            className="input mt-1"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </label>
        <label className="block text-sm text-[#CBD5E1]">
          New password
          <input
            className="input mt-1"
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        {newPassword && (
          <label className="block text-sm text-[#CBD5E1]">
            Confirm new password
            <input
              className="input mt-1"
              type="password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
          </label>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]"
        >
          {error}
        </p>
      )}
      {saved && (
        <p className="rounded-lg border border-[#124E3B] bg-[#0E2E24] px-3 py-2 text-sm text-[#10B981]">
          Account details updated.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <motion.button
          type="button"
          className="btn-ghost"
          onClick={onClose}
          {...tactileProps()}
        >
          Close
        </motion.button>
        <motion.button
          className="btn-primary"
          disabled={busy}
          {...tactileProps(busy)}
        >
          {busy ? "Saving…" : "Save changes"}
        </motion.button>
      </div>
    </AnimatedModal>
  );
}
