import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { SNAPPY_SPRING } from '../lib/motion';
import FinDosLogo from './FinDosLogo';
import Footer from './Footer';

export function PadlockHeroIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="mx-auto h-12 w-12 text-[#10B981] drop-shadow-[0_0_14px_rgba(16,185,129,0.28)]"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M12 2.25a4.5 4.5 0 00-4.5 4.5v2.25H6.75A2.25 2.25 0 004.5 11.25v8.25a2.25 2.25 0 002.25 2.25h10.5a2.25 2.25 0 002.25-2.25v-8.25a2.25 2.25 0 00-2.25-2.25H16.5V6.75a4.5 4.5 0 00-4.5-4.5zm2.5 6.75V6.75a2.5 2.5 0 00-5 0V9h5zm-2.5 4.25a1.5 1.5 0 00-.75 2.8V17.5a.75.75 0 001.5 0v-1.45a1.5 1.5 0 00-.75-2.8z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function PaperPlaneHeroIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="mx-auto h-12 w-12 text-[#10B981] drop-shadow-[0_0_14px_rgba(16,185,129,0.28)]"
      aria-hidden="true"
    >
      <path d="M21.426 2.574a1 1 0 00-1.036-.232L2.64 9.01a1 1 0 00-.058 1.848l6.716 2.878 2.878 6.716a1 1 0 001.848-.058l6.668-17.75a1 1 0 00-.266-1.07zM9.894 12.692l6.434-6.434-4.742 10.67-1.692-4.236z" />
    </svg>
  );
}

export function ResetPadlockHeroIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="mx-auto h-12 w-12 text-[#10B981] drop-shadow-[0_0_14px_rgba(16,185,129,0.28)]"
      aria-hidden="true"
    >
      <path
        d="M8.5 9V6.5a3.5 3.5 0 016.85-1"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="5" y="9" width="14" height="12" rx="2.5" fill="currentColor" />
      <path
        d="M14.7 13.75A3 3 0 1015 16.5"
        stroke="#052E16"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M15.1 11.95v2.25h-2.25"
        stroke="#052E16"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EnvelopeInputIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 ${className}`} aria-hidden="true">
      <path d="M3 4a2 2 0 00-2 2v1.161l8.441 4.221a1.25 1.25 0 001.118 0L19 7.162V6a2 2 0 00-2-2H3z" />
      <path d="M19 8.839l-7.77 3.885a2.75 2.75 0 01-2.46 0L1 8.839V14a2 2 0 002 2h14a2 2 0 002-2V8.839z" />
    </svg>
  );
}

export function LockInputIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 ${className}`} aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 1a4.5 4.5 0 00-4.5 4.5V9H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-.5V5.5A4.5 4.5 0 0010 1zm3 8V5.5a3 3 0 10-6 0V9h6z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function EyeToggleButton({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? 'Hide password' : 'Show password'}
      className="absolute inset-y-0 right-2.5 inline-flex items-center px-1 text-[#94A3B8] transition hover:text-[#F8FAFC]"
    >
      {visible ? (
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M3.28 2.22a.75.75 0 00-1.06 1.06l14.5 14.5a.75.75 0 101.06-1.06l-1.745-1.745a10.029 10.029 0 003.3-4.38 1.651 1.651 0 000-1.185A10.004 10.004 0 009.999 3a9.956 9.956 0 00-4.744 1.194L3.28 2.22zM7.752 6.69l1.092 1.092a2.5 2.5 0 013.374 3.373l1.091 1.092a4 4 0 00-5.557-5.557z"
            clipRule="evenodd"
          />
          <path d="M10.748 13.93l2.523 2.523a9.987 9.987 0 01-3.27.547c-4.258 0-7.894-2.66-9.337-6.41a1.651 1.651 0 010-1.186A10.007 10.007 0 012.839 6.02L6.07 9.252a4 4 0 004.678 4.678z" />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path d="M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />
          <path
            fillRule="evenodd"
            d="M.664 10.59a1.651 1.651 0 010-1.186A10.004 10.004 0 0110 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0110 17c-4.257 0-7.893-2.66-9.336-6.41zM14 10a4 4 0 11-8 0 4 4 0 018 0z"
            clipRule="evenodd"
          />
        </svg>
      )}
    </button>
  );
}

export function ButtonSpinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
    </svg>
  );
}

export function PrimaryMotionButton({
  disabled,
  children,
}: {
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="submit"
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={SNAPPY_SPRING}
      className="btn-primary w-full gap-2 py-2.5 shadow-sm shadow-[#10B981]/20"
    >
      {children}
    </motion.button>
  );
}

export function BackToLoginFooter() {
  return (
    <div className="pt-1 text-center">
      <Link
        to="/login"
        className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8] underline underline-offset-4 transition hover:text-[#10B981]"
      >
        BACK TO LOGIN
      </Link>
    </div>
  );
}

export function AuthShell({
  contentClassName = 'w-full max-w-md',
  children,
}: {
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-viewport flex flex-col bg-[#0B1018] text-[#F8FAFC]">
      <div className="flex flex-1 flex-col px-4 py-4 sm:py-6">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 pb-4 sm:pb-6">
          <Link to="/" className="min-w-0">
            <FinDosLogo showTag />
          </Link>
          <Link to="/" className="shrink-0 whitespace-nowrap text-xs font-medium text-[#94A3B8] transition hover:text-[#F8FAFC] sm:text-sm">
            ← Back to home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center py-2">
          <div className={contentClassName}>
            {children}
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}

export function AuthRecoveryShell({ children }: { children: ReactNode }) {
  return (
    <AuthShell contentClassName="w-full max-w-md">
      <div className="card-dark px-6 py-7 sm:px-8 sm:py-8">
        {children}
      </div>
    </AuthShell>
  );
}
