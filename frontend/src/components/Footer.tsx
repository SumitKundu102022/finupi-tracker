import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import FinDosLogo from './FinDosLogo';

export default function Footer() {
  const { user } = useAuth();
  const apkUrl = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-[#1F2A38] bg-[#0B1018]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3.5 px-4 py-5 text-sm text-[#94A3B8] md:flex-row md:items-center md:justify-between md:py-6">
        <div className="flex w-full items-center justify-between gap-3 md:w-auto md:justify-start">
          <Link to="/" className="shrink-0 focus:outline-none" aria-label="FinDos home">
            <FinDosLogo size="sm" />
          </Link>
          <span className="hidden text-[#243142] md:inline" aria-hidden="true">·</span>
          <p className="text-right text-[11px] text-[#64748B] sm:text-xs md:text-left">
            &copy; {year} FinDos. All rights reserved.
          </p>
        </div>

        <nav
          className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-2 text-xs sm:gap-x-4 sm:text-sm md:w-auto md:justify-end md:gap-x-5"
          aria-label="Footer navigation"
        >
          {user ? (
            <>
              <Link to="/" className="whitespace-nowrap transition hover:text-[#F8FAFC]">Dashboard</Link>
              <Link to="/welcome" className="whitespace-nowrap transition hover:text-[#F8FAFC]">About</Link>
            </>
          ) : (
            <>
              <Link to="/" className="whitespace-nowrap transition hover:text-[#F8FAFC]">Home</Link>
              <Link to="/login" className="whitespace-nowrap transition hover:text-[#F8FAFC]">Sign in</Link>
              <Link to="/signup" className="whitespace-nowrap transition hover:text-[#F8FAFC]">Create account</Link>
            </>
          )}
          {apkUrl && (
            <a
              href={apkUrl}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap text-[#10B981] transition hover:underline"
            >
              Download FinDos APK
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
