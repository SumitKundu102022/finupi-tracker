import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import FinDosLogo from './FinDosLogo';

export default function Footer() {
  const { user } = useAuth();
  const apkUrl = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-[#1F2A38] bg-[#0B1018]">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 text-sm text-[#94A3B8] sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <Link to="/" className="w-fit focus:outline-none" aria-label="FinDos home">
            <FinDosLogo size="sm" />
          </Link>
          <span className="hidden text-[#243142] sm:inline" aria-hidden="true">·</span>
          <p className="text-xs text-[#64748B]">
            &copy; {year} FinDos. All rights reserved.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Footer navigation">
          {user ? (
            <>
              <Link to="/" className="transition hover:text-[#F8FAFC]">Dashboard</Link>
              <Link to="/welcome" className="transition hover:text-[#F8FAFC]">About</Link>
            </>
          ) : (
            <>
              <Link to="/" className="transition hover:text-[#F8FAFC]">Home</Link>
              <Link to="/login" className="transition hover:text-[#F8FAFC]">Sign in</Link>
              <Link to="/signup" className="transition hover:text-[#F8FAFC]">Create account</Link>
            </>
          )}
          {apkUrl && (
            <a
              href={apkUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[#10B981] transition hover:underline"
            >
              Download FinDos APK
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
