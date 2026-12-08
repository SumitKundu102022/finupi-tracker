import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';

export default function AuthPage({ mode }: { mode: 'signin' | 'signup' }) {
  const { signIn, signUp } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <div className="grid min-h-screen place-items-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-xl font-semibold">UPI Tracker</h1>
          <p className="text-sm text-slate-500">{isSignup ? 'Create your account' : 'Sign in to your account'}</p>
        </div>
        {isSignup && (
          <label className="block text-sm">Name
            <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" />
          </label>
        )}
        <label className="block text-sm">Email
          <input className="input mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label className="block text-sm">Password
          <input className="input mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            required minLength={8} autoComplete={isSignup ? 'new-password' : 'current-password'} />
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : isSignup ? 'Sign up' : 'Sign in'}</button>
        <p className="text-center text-sm text-slate-500">
          {isSignup ? <>Already have an account? <Link className="text-indigo-600" to="/login">Sign in</Link></>
            : <>New here? <Link className="text-indigo-600" to="/signup">Create an account</Link></>}
        </p>
      </form>
    </div>
  );
}
