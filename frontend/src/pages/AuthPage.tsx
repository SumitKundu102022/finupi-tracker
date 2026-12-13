import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';
import { fadeInUp, skeletonCrossfade, staggerContainer, staggerItem, tactileProps } from '../lib/motion';
import FinDosLogo from '../components/FinDosLogo';
import Footer from '../components/Footer';
import { AuthPageSkeleton } from '../components/Skeleton';

export default function AuthPage({ mode }: { mode: 'signin' | 'signup' }) {
  const { loading: authLoading, signIn, signUp } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isSignup) await signUp(name, email, password);
      else await signIn(email, password);
      nav('/', { replace: true });
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.details?.join(', ') || apiErr.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence mode="wait">
      {authLoading ? (
        <motion.div
          key={`auth-skeleton-${mode}`}
          variants={skeletonCrossfade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          <AuthPageSkeleton mode={mode} />
        </motion.div>
      ) : (
        <motion.div
          key={`auth-content-${mode}`}
          variants={fadeInUp}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="flex min-h-screen flex-col bg-[#0B1018] text-[#F8FAFC]"
        >
          <div className="flex-1 px-4 py-8 pb-12">
            <div className="mx-auto flex max-w-5xl items-center justify-between pb-8">
              <Link to="/"><FinDosLogo showTag /></Link>
              <Link to="/" className="text-sm font-medium text-[#94A3B8] hover:text-[#F8FAFC]">
                ← Back to home
              </Link>
            </div>

            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="mx-auto grid max-w-5xl items-center gap-8 lg:grid-cols-2"
            >
              <motion.div variants={staggerItem} className="hidden space-y-5 pr-4 lg:block">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#124E3B] bg-[#0E2E24] px-3 py-1 text-xs font-medium text-[#10B981]">
                  FinDos Personal Finance
                </span>
                <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC]">
                  {isSignup ? 'Start syncing your UPI payments in minutes.' : 'Welcome back to your FinDos ledger.'}
                </h1>
                <p className="text-sm leading-relaxed text-[#94A3B8]">
                  Monitor monthly balance, stay ahead of weekly spend margins, and review every auto-captured UPI transaction in one clean dashboard.
                </p>
                <div className="grid gap-3 pt-2 text-sm text-[#94A3B8]">
                  <div className="rounded-xl border border-[#1F2A38] bg-[#131A24] p-3.5">
                    <p className="font-medium text-[#F8FAFC]">QR-Code Android Pairing</p>
                    <p className="text-xs text-[#64748B]">Connect your phone in seconds with a revocable device key.</p>
                  </div>
                  <div className="rounded-xl border border-[#1F2A38] bg-[#131A24] p-3.5">
                    <p className="font-medium text-[#F8FAFC]">Private by Design</p>
                    <p className="text-xs text-[#64748B]">OTPs are blocked on-device and access tokens stay in memory.</p>
                  </div>
                </div>
              </motion.div>

              <motion.form variants={staggerItem} onSubmit={submit} className="card-dark mx-auto w-full max-w-md space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-[#F8FAFC]">
              {isSignup ? 'Create your FinDos account' : 'Sign in to FinDos'}
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              {isSignup ? 'Free forever for personal UPI expense tracking' : 'Enter your email and password to continue'}
            </p>
          </div>

          {isSignup && (
            <label className="block text-sm font-medium text-[#CBD5E1]">Full name
              <input
                className="input mt-1 font-normal"
                placeholder="e.g. Sumit"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={80}
                autoComplete="name"
              />
            </label>
          )}

          <label className="block text-sm font-medium text-[#CBD5E1]">Email address
            <input
              className="input mt-1 font-normal"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </label>

          <div className="block text-sm font-medium text-[#CBD5E1]">
            <div className="flex items-center justify-between">
              <label htmlFor="auth-password">Password</label>
              {!isSignup && (
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-[#10B981] transition hover:underline"
                >
                  Forgot Password?
                </Link>
              )}
            </div>
            <div className="relative mt-1">
              <input
                id="auth-password"
                className="input pr-16 font-normal"
                type={showPwd ? 'text' : 'password'}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute inset-y-0 right-2.5 text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                {showPwd ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg border border-[#4C1D24] bg-[#2A161B] px-3 py-2 text-sm text-[#F87171]">{error}</p>}

          <motion.button className="btn-primary w-full py-2.5" disabled={busy} {...tactileProps(busy)}>
            {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
          </motion.button>

                <p className="text-center text-sm text-[#94A3B8]">
                  {isSignup ? (
                    <>Already have an account? <Link className="font-medium text-[#10B981] hover:underline" to="/login">Sign in</Link></>
                  ) : (
                    <>New to FinDos? <Link className="font-medium text-[#10B981] hover:underline" to="/signup">Create an account</Link></>
                  )}
                </p>
              </motion.form>
            </motion.div>
          </div>

          <Footer />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
