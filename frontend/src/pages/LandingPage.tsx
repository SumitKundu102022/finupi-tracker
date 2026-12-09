import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import FinDosLogo from '../components/FinDosLogo';
import ProfileMenu from '../components/ProfileMenu';
import AccountModal from '../components/AccountModal';
import HelpModal from '../components/HelpModal';
import FeedbackModal from '../components/FeedbackModal';

const PREVIEW_TXNS = [
  { name: 'Swiggy', app: 'Google Pay', cat: 'Food', amount: '-₹250.00', credit: false, badge: 'bg-orange-50 text-orange-700' },
  { name: 'Rahul Sharma', app: 'PhonePe', cat: 'Income', amount: '+₹1,500.00', credit: true, badge: 'bg-emerald-50 text-emerald-700' },
  { name: 'Uber India', app: 'SuperPay', cat: 'Travel', amount: '-₹189.00', credit: false, badge: 'bg-sky-50 text-sky-700' },
  { name: 'Zomato', app: 'Bank SMS', cat: 'Food', amount: '-₹350.00', credit: false, badge: 'bg-orange-50 text-orange-700' },
];

const SUPPORTED_APPS = [
  'Google Pay',
  'PhonePe',
  'Paytm',
  'Super.money',
  'CRED',
  'Amazon Pay',
  'BHIM',
  'HDFC / SBI / ICICI / Axis SMS',
];

export default function LandingPage() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const [showAccount, setShowAccount] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const apkUrl = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
  const devUnlocked = Boolean(sessionStorage.getItem('findos_dev_token'));

  const handleSignOut = async () => {
    sessionStorage.removeItem('findos_dev_token');
    await signOut();
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-indigo-50/40 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5">
          <Link to="/" className="focus:outline-none">
            <FinDosLogo showTag />
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#how-it-works" className="transition hover:text-slate-900">How it works</a>
            <a href="#security" className="transition hover:text-slate-900">Privacy &amp; Sync</a>
            <a href="#apps" className="transition hover:text-slate-900">Supported Apps</a>
          </nav>
          {user ? (
            <div className="flex items-center gap-2.5">
              <Link to="/" className="btn-primary text-xs sm:text-sm">Dashboard</Link>
              <ProfileMenu
                user={user}
                devUnlocked={devUnlocked}
                onGoDashboard={() => nav('/')}
                onOpenAccount={() => setShowAccount(true)}
                onOpenHelp={() => setShowHelp(true)}
                onOpenFeedback={() => setShowFeedback(true)}
                onSignOut={handleSignOut}
              />
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <Link to="/login" className="btn-ghost">Sign in</Link>
              <Link to="/signup" className="btn-primary">Get started</Link>
            </div>
          )}
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-12 lg:py-20">
        <div className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Automatic UPI &amp; Bank SMS Tracking
          </div>

          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Every UPI payment tracked automatically.{' '}
            <span className="text-indigo-600">Zero manual entry.</span>
          </h1>

          <p className="text-base leading-relaxed text-slate-600 sm:text-lg">
            <strong>FinDos</strong> connects your Android payment notifications straight to your personal
            finance dashboard. Track net balance, weekly spending limits, and categorized UPI expenses
            in real time—without typing a single entry.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {user ? (
              <Link to="/" className="btn-primary px-5 py-2.5 text-base shadow-sm shadow-indigo-200">
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link to="/signup" className="btn-primary px-5 py-2.5 text-base shadow-sm shadow-indigo-200">
                  Create free account
                </Link>
                <Link to="/login" className="btn-ghost px-5 py-2.5 text-base">
                  Sign in
                </Link>
              </>
            )}
            {apkUrl && (
              <a
                href={apkUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
              >
                Download FinDos APK
              </a>
            )}
          </div>

          <p className="text-xs text-slate-500">
            OTPs, PINs, and payment requests are filtered on-device before anything leaves your phone.
          </p>
        </div>

        {/* Interactive Preview Mockup */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xl shadow-slate-200/60">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FinDosLogo size="sm" />
                <span className="text-xs text-slate-400">· Overview</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Auto-Sync Active
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <p className="text-xs text-slate-500">Net account balance</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">₹42,611.00</p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-500">Weekly margin left</p>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    On track
                  </span>
                </div>
                <p className="mt-1 text-2xl font-bold text-emerald-700">₹1,711.00</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full w-2/5 rounded-full bg-emerald-500" />
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Live captured notifications</p>
              {PREVIEW_TXNS.map((t) => (
                <div key={t.name + t.amount} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">{t.name}</p>
                    <p className="text-[11px] text-slate-400">{t.app}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${t.badge}`}>{t.cat}</span>
                    <span className={`font-semibold tabular-nums ${t.credit ? 'text-emerald-600' : 'text-red-600'}`}>
                      {t.amount}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-t border-slate-200/80 bg-white py-14">
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-slate-900">Up and running in 2 minutes</h2>
            <p className="mt-1 text-sm text-slate-600">No bank passwords, no SMS scraping permissions, no manual spreadsheets.</p>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Create your FinDos account',
                desc: 'Sign up, enter your opening balance and weekly spending limit for the month.',
              },
              {
                step: '02',
                title: 'Pair the FinDos Android app',
                desc: 'Install FinDos APK, grant notification access, and scan your personal QR code from Phone sync keys.',
              },
              {
                step: '03',
                title: 'Track & refine effortlessly',
                desc: 'Transactions appear automatically with smart categories, duplicate removal, and weekly budget alerts.',
              },
            ].map((item) => (
              <div key={item.step} className="card space-y-2">
                <span className="inline-block rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-600">
                  STEP {item.step}
                </span>
                <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Supported apps */}
      <section id="security" className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card space-y-3">
            <h3 className="text-lg font-semibold text-slate-900">Built for privacy &amp; accuracy</h3>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>• <strong>On-device OTP shield:</strong> OTPs, PINs, and verification codes are blocked before leaving your phone.</li>
              <li>• <strong>Smart 2-minute dedup:</strong> If both Google Pay and your bank SMS notify for the same payment, FinDos logs it only once.</li>
              <li>• <strong>Revocable device keys:</strong> Each phone gets a unique `upik_` key you can revoke or delete anytime.</li>
              <li>• <strong>Offline retry queue:</strong> Android WorkManager queues alerts when you are offline and syncs automatically when back online.</li>
            </ul>
          </div>

          <div id="apps" className="card space-y-3">
            <h3 className="text-lg font-semibold text-slate-900">Works with your favorite Indian apps</h3>
            <p className="text-sm text-slate-600">
              Captures alerts across major UPI apps, OEM SMS apps (Google, Samsung, Xiaomi, OnePlus, Vivo), and bank notifications:
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {SUPPORTED_APPS.map((app) => (
                <span key={app} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
                  {app}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-slate-500">
          <FinDosLogo size="sm" />
          <div className="flex items-center gap-4">
            {user ? (
              <Link to="/" className="hover:text-slate-800">Dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="hover:text-slate-800">Sign in</Link>
                <Link to="/signup" className="hover:text-slate-800">Create account</Link>
              </>
            )}
            {apkUrl && (
              <a href={apkUrl} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
                Download FinDos APK
              </a>
            )}
          </div>
        </div>
      </footer>

      {showAccount && <AccountModal onClose={() => setShowAccount(false)} />}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      {showFeedback && <FeedbackModal onClose={() => setShowFeedback(false)} />}
    </div>
  );
}
