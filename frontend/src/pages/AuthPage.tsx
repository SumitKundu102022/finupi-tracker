import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';
import FinDosLogo from '../components/FinDosLogo';

export default function AuthPage({ mode }: { mode: 'signin' | 'signup' }) {
  const { signIn, signUp } = useAuth();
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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/60 px-4 py-8">
      <div className="mx-auto flex max-w-5xl items-center justify-between pb-8">
        <Link to="/"><FinDosLogo showTag /></Link>
        <Link to="/" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Back to home
        </Link>
      </div>

      <div className="mx-auto grid max-w-5xl items-center gap-8 lg:grid-cols-2">
        <div className="hidden space-y-5 pr-4 lg:block">
          <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            FinDos Personal Finance
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {isSignup ? 'Start syncing your UPI payments in minutes.' : 'Welcome back to your FinDos ledger.'}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Monitor monthly balance, stay ahead of weekly spend margins, and review every auto-captured UPI transaction in one clean dashboard.
          </p>
          <div className="grid gap-3 pt-2 text-sm text-slate-600">
            <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
              <p className="font-medium text-slate-900">QR-Code Android Pairing</p>
              <p className="text-xs text-slate-500">Connect your phone in seconds with a revocable device key.</p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
              <p className="font-medium text-slate-900">Private by Design</p>
              <p className="text-xs text-slate-500">OTPs are blocked on-device and access tokens stay in memory.</p>
            </div>
          </div>
        </div>

        <form onSubmit={submit} className="card mx-auto w-full max-w-md space-y-4 shadow-lg shadow-slate-200/50">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {isSignup ? 'Create your FinDos account' : 'Sign in to FinDos'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {isSignup ? 'Free forever for personal UPI expense tracking' : 'Enter your email and password to continue'}
            </p>
          </div>

          {isSignup && (
            <label className="block text-sm font-medium text-slate-700">Full name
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

          <label className="block text-sm font-medium text-slate-700">Email address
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

          <label className="block text-sm font-medium text-slate-700">Password
            <div className="relative mt-1">
              <input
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
                className="absolute inset-y-0 right-2.5 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                {showPwd ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <button className="btn-primary w-full py-2.5" disabled={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
          </button>

          <p className="text-center text-sm text-slate-500">
            {isSignup ? (
              <>Already have an account? <Link className="font-medium text-indigo-600 hover:underline" to="/login">Sign in</Link></>
            ) : (
              <>New to FinDos? <Link className="font-medium text-indigo-600 hover:underline" to="/signup">Create an account</Link></>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
