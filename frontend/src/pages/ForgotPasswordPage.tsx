import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ApiError, post } from '../lib/api';
import { maskEmail } from '../lib/format';
import { SNAPPY_SPRING, fadeInUp } from '../lib/motion';
import { useToast } from '../components/Toast';
import {
  AuthRecoveryShell,
  BackToLoginFooter,
  ButtonSpinner,
  EnvelopeInputIcon,
  PadlockHeroIcon,
  PaperPlaneHeroIcon,
  PrimaryMotionButton,
} from '../components/PasswordRecoveryCard';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SEC = 30;

export default function ForgotPasswordPage() {
  const toast = useToast();
  const [step, setStep] = useState<'request' | 'sent'>('request');
  const [email, setEmail] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (step !== 'sent' || cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, cooldown]);

  async function submitEmail(e: FormEvent) {
    e.preventDefault();
    const cleaned = email.trim();
    if (!EMAIL_RE.test(cleaned)) {
      setError('Please enter a valid email address.');
      return;
    }

    setError(null);
    setBusy(true);
    try {
      await post('/auth/forgot-password', { email: cleaned });
      setSubmittedEmail(cleaned);
      setCooldown(RESEND_COOLDOWN_SEC);
      setStep('sent');
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.details?.join(', ') || apiErr.message || 'Unable to send reset email right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (cooldown > 0 || busy || !submittedEmail) return;
    setError(null);
    setBusy(true);
    try {
      await post('/auth/forgot-password', { email: submittedEmail });
      setCooldown(RESEND_COOLDOWN_SEC);
      toast.success('Reset email sent again. Please check your inbox.');
    } catch (err) {
      const apiErr = err as ApiError;
      toast.error(apiErr.details?.join(', ') || apiErr.message || 'Unable to resend reset email.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthRecoveryShell>
      <AnimatePresence mode="wait">
        {step === 'request' ? (
          <motion.form
            key="step-request"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            onSubmit={submitEmail}
            noValidate
            className="space-y-5"
          >
            <h1 className="text-center text-2xl font-bold tracking-tight text-[#10B981]">
              Forgot Password
            </h1>

            <PadlockHeroIcon />

            <p className="text-center text-sm leading-relaxed text-[#94A3B8]">
              We&apos;ll send you an email to reset your password.
            </p>

            <div>
              <label htmlFor="forgot-email" className="sr-only">
                Your Email
              </label>
              <div className="group relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] transition-colors group-focus-within:text-[#10B981]">
                  <EnvelopeInputIcon />
                </span>
                <input
                  id="forgot-email"
                  type="email"
                  className="input py-2.5 pl-10"
                  placeholder="Your Email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  autoComplete="email"
                  required
                  maxLength={254}
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]">
                {error}
              </p>
            )}

            <PrimaryMotionButton disabled={busy}>
              {busy && <ButtonSpinner />}
              <span>{busy ? 'Sending…' : 'Submit'}</span>
            </PrimaryMotionButton>

            <BackToLoginFooter />
          </motion.form>
        ) : (
          <motion.div
            key="step-sent"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="space-y-5 text-center"
          >
            <h1 className="text-2xl font-bold tracking-tight text-[#10B981]">
              Check your Email
            </h1>

            <PaperPlaneHeroIcon />

            <div className="space-y-1 text-sm leading-relaxed text-[#94A3B8]">
              <p>We&apos;ve sent an email to the address</p>
              <p className="break-all font-semibold text-[#10B981]">
                {maskEmail(submittedEmail)}
              </p>
              <p className="pt-2">
                Please check your (and your spam folder, just in case) for an email from{' '}
                <strong className="font-semibold text-[#F8FAFC]">FinDos</strong>.
              </p>
            </div>

            <motion.a
              href="https://mail.google.com"
              target="_blank"
              rel="noreferrer"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={SNAPPY_SPRING}
              className="btn-primary w-full py-2.5 shadow-sm shadow-[#10B981]/20"
            >
              Check Email
            </motion.a>

            <div className="text-xs text-[#94A3B8]">
              <span>Didn&apos;t receive the email? </span>
              {cooldown > 0 ? (
                <span className="font-medium text-[#64748B] tabular-nums">
                  Resend in {cooldown}s
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResend}
                  className="font-semibold text-[#10B981] transition hover:underline disabled:opacity-50"
                >
                  {busy ? 'Sending…' : 'Resend'}
                </button>
              )}
            </div>

            <BackToLoginFooter />
          </motion.div>
        )}
      </AnimatePresence>
    </AuthRecoveryShell>
  );
}
