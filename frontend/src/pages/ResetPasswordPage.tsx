import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ApiError, post } from '../lib/api';
import { fadeInUp } from '../lib/motion';
import { useToast } from '../components/Toast';
import {
  AuthRecoveryShell,
  BackToLoginFooter,
  ButtonSpinner,
  EyeToggleButton,
  LockInputIcon,
  PrimaryMotionButton,
  ResetPadlockHeroIcon,
} from '../components/PasswordRecoveryCard';

const MIN_PASSWORD_LEN = 8;

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const token = (searchParams.get('token') || '').trim();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touchedSubmit, setTouchedSubmit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lengthInvalid = newPassword.length > 0 && newPassword.length < MIN_PASSWORD_LEN;
  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const missingOnSubmit = touchedSubmit && newPassword.length < MIN_PASSWORD_LEN;
  const tokenMissing = !token;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouchedSubmit(true);
    setError(null);

    if (tokenMissing) {
      setError('Reset link is invalid or has expired. Please request a new one.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LEN) {
      setError(`Password must be at least ${MIN_PASSWORD_LEN} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      await post('/auth/reset-password', { token, newPassword });
      toast.success('Password reset successfully! Sign in with your new password.');
      nav('/login', { replace: true });
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.details?.join(', ') || apiErr.message || 'Reset link is invalid or has expired. Please request a new one.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthRecoveryShell>
      <motion.form
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        exit="exit"
        onSubmit={submit}
        noValidate
        className="space-y-5"
      >
        <h1 className="text-center text-2xl font-bold tracking-tight text-[#10B981]">
          Reset Password
        </h1>

        <ResetPadlockHeroIcon />

        {tokenMissing && !error && (
          <div role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2.5 text-center text-xs text-[#F87171]">
            Reset link is missing or incomplete.{' '}
            <Link to="/forgot-password" className="font-semibold text-[#10B981] underline">
              Request a new one
            </Link>
          </div>
        )}

        <div className="space-y-3.5">
          <div>
            <label htmlFor="reset-new-password" className="sr-only">
              New Password
            </label>
            <div className="group relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] transition-colors group-focus-within:text-[#10B981]">
                <LockInputIcon />
              </span>
              <input
                id="reset-new-password"
                type={showNew ? 'text' : 'password'}
                className={`input py-2.5 pl-10 pr-11 ${lengthInvalid || missingOnSubmit ? 'border-[#4C1D24] focus:border-[#EF4444] focus:ring-[#EF4444]/15' : ''}`}
                placeholder="New Password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                }}
                required
                minLength={MIN_PASSWORD_LEN}
                maxLength={128}
                autoComplete="new-password"
              />
              <EyeToggleButton visible={showNew} onToggle={() => setShowNew((v) => !v)} />
            </div>
            {(lengthInvalid || missingOnSubmit) && (
              <p className="mt-1.5 text-xs text-[#F87171]">
                Password must be at least {MIN_PASSWORD_LEN} characters.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="sr-only">
              Confirm New Password
            </label>
            <div className="group relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] transition-colors group-focus-within:text-[#10B981]">
                <LockInputIcon />
              </span>
              <input
                id="reset-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                className={`input py-2.5 pl-10 pr-11 ${mismatch ? 'border-[#4C1D24] focus:border-[#EF4444] focus:ring-[#EF4444]/15' : ''}`}
                placeholder="Confirm New Password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                required
                minLength={MIN_PASSWORD_LEN}
                maxLength={128}
                autoComplete="new-password"
              />
              <EyeToggleButton visible={showConfirm} onToggle={() => setShowConfirm((v) => !v)} />
            </div>
            {mismatch && (
              <p role="alert" className="mt-1.5 text-xs text-[#F87171]">
                Passwords do not match.
              </p>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]">
            <p>{error}</p>
            <Link to="/forgot-password" className="mt-1 inline-block text-xs font-semibold text-[#10B981] hover:underline">
              Request a new reset link →
            </Link>
          </div>
        )}

        <PrimaryMotionButton disabled={busy || tokenMissing}>
          {busy && <ButtonSpinner />}
          <span>{busy ? 'Resetting…' : 'Reset Password'}</span>
        </PrimaryMotionButton>

        <BackToLoginFooter />
      </motion.form>
    </AuthRecoveryShell>
  );
}
