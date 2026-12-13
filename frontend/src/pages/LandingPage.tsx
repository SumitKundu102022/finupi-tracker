import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { fadeInUp, skeletonCrossfade, staggerContainer, staggerItem } from '../lib/motion';
import FinDosLogo from '../components/FinDosLogo';
import Footer from '../components/Footer';
import MobileDrawer, { HamburgerButton } from '../components/MobileDrawer';
import ProfileMenu, { initialsOf } from '../components/ProfileMenu';
import AccountModal from '../components/AccountModal';
import HelpModal from '../components/HelpModal';
import FeedbackModal from '../components/FeedbackModal';
import { LandingPageSkeleton } from '../components/Skeleton';

const PREVIEW_TXNS = [
  { name: 'Swiggy', app: 'Google Pay', cat: 'Food', amount: '-₹250.00', credit: false, badge: 'border border-[#523C14] bg-[#282112] text-[#F59E0B]' },
  { name: 'Rahul Sharma', app: 'PhonePe', cat: 'Transfers', amount: '+₹1,500.00', credit: true, badge: 'border border-[#124E3B] bg-[#0E2E24] text-[#10B981]' },
  { name: 'Uber India', app: 'SuperPay', cat: 'Travel', amount: '-₹189.00', credit: false, badge: 'border border-sky-400/25 bg-sky-500/15 text-sky-300' },
  { name: 'Zomato', app: 'Bank SMS', cat: 'Food', amount: '-₹350.00', credit: false, badge: 'border border-[#523C14] bg-[#282112] text-[#F59E0B]' },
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
  const { user, loading: authLoading, signOut } = useAuth();
  const nav = useNavigate();
  const [showAccount, setShowAccount] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const apkUrl = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
  const devUnlocked = Boolean(sessionStorage.getItem('findos_dev_token'));
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  const jumpToSection = (id: string) => {
    closeMobileMenu();
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSignOut = async () => {
    sessionStorage.removeItem('findos_dev_token');
    await signOut();
  };

  return (
    <AnimatePresence mode="wait">
      {authLoading ? (
        <motion.div
          key="landing-skeleton"
          variants={skeletonCrossfade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          <LandingPageSkeleton />
        </motion.div>
      ) : (
        <motion.div
          key="landing-content"
          variants={fadeInUp}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="min-h-viewport flex flex-col bg-[#0B1018] text-[#F8FAFC]"
        >
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#1F2A38] bg-[#0B1018]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5">
          <Link to="/" className="focus:outline-none">
            <FinDosLogo showTag />
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-[#94A3B8] md:flex">
            <a href="#how-it-works" className="transition hover:text-[#F8FAFC]">How it works</a>
            <a href="#security" className="transition hover:text-[#F8FAFC]">Privacy &amp; Sync</a>
            <a href="#apps" className="transition hover:text-[#F8FAFC]">Supported Apps</a>
          </nav>
          {user ? (
            <div className="hidden items-center gap-2.5 md:flex">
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
            <div className="hidden items-center gap-2.5 md:flex">
              <Link to="/login" className="btn-ghost">Sign in</Link>
              <Link to="/signup" className="btn-primary">Get started</Link>
            </div>
          )}

          {/* Mobile Hamburger Button (Right Side) */}
          <HamburgerButton
            open={mobileMenuOpen}
            controls="landing-mobile-drawer"
            onClick={() => setMobileMenuOpen(true)}
            className="md:hidden"
          />
        </div>
      </header>

      <MobileDrawer
        id="landing-mobile-drawer"
        open={mobileMenuOpen}
        onClose={closeMobileMenu}
        expandMediaQuery="(min-width: 768px)"
        ariaLabel="Landing navigation menu"
        header={<FinDosLogo size="sm" />}
        footer={
          user ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 px-2 pb-1">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#10B981] text-xs font-bold text-[#052E16]">
                  {initialsOf(user.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#F8FAFC]">{user.name}</p>
                  <p className="truncate text-xs text-[#94A3B8]">{user.email}</p>
                </div>
              </div>
              <Link
                to="/"
                onClick={closeMobileMenu}
                className="btn-primary w-full justify-center"
              >
                Go to Dashboard
              </Link>
              <div className="space-y-0.5 pt-1 text-sm">
                <button
                  type="button"
                  onClick={() => { closeMobileMenu(); setShowAccount(true); }}
                  className="block w-full rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
                >
                  Edit account details
                </button>
                <button
                  type="button"
                  onClick={() => { closeMobileMenu(); setShowHelp(true); }}
                  className="block w-full rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
                >
                  Help
                </button>
                <button
                  type="button"
                  onClick={() => { closeMobileMenu(); setShowFeedback(true); }}
                  className="block w-full rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
                >
                  Send feedback
                </button>
                <button
                  type="button"
                  onClick={() => { closeMobileMenu(); handleSignOut(); }}
                  className="mt-1 block w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-[#F87171] transition hover:bg-[#2A161B]"
                >
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <Link
                to="/login"
                onClick={closeMobileMenu}
                className="btn-ghost w-full justify-center"
              >
                Sign in
              </Link>
              <Link
                to="/signup"
                onClick={closeMobileMenu}
                className="btn-primary w-full justify-center"
              >
                Get started
              </Link>
            </div>
          )
        }
      >
        <nav className="space-y-1" aria-label="Mobile landing navigation">
          <a
            href="#how-it-works"
            onClick={(e) => { e.preventDefault(); jumpToSection('how-it-works'); }}
            className="block rounded-xl px-3.5 py-2.5 text-[15px] font-medium text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
          >
            How it works
          </a>
          <a
            href="#security"
            onClick={(e) => { e.preventDefault(); jumpToSection('security'); }}
            className="block rounded-xl px-3.5 py-2.5 text-[15px] font-medium text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
          >
            Privacy &amp; Sync
          </a>
          <a
            href="#apps"
            onClick={(e) => { e.preventDefault(); jumpToSection('apps'); }}
            className="block rounded-xl px-3.5 py-2.5 text-[15px] font-medium text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
          >
            Supported Apps
          </a>
          {apkUrl && (
            <a
              href={apkUrl}
              target="_blank"
              rel="noreferrer"
              onClick={closeMobileMenu}
              className="mt-2 block rounded-xl border border-[#124E3B] bg-[#0E2E24] px-3.5 py-2.5 text-[15px] font-medium text-[#10B981] transition hover:bg-[#124E3B]"
            >
              Download FinDos APK
            </a>
          )}
        </nav>
      </MobileDrawer>

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-12 lg:py-20">
        <div className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#124E3B] bg-[#0E2E24] px-3 py-1 text-xs font-medium text-[#10B981]">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            Automatic UPI &amp; Bank SMS Tracking
          </div>

          <h1 className="text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
            Every UPI payment tracked automatically.{' '}
            <span className="text-[#10B981]">Zero manual entry.</span>
          </h1>

          <p className="text-base leading-relaxed text-[#94A3B8] sm:text-lg">
            <strong className="text-[#F8FAFC]">FinDos</strong> connects your Android payment notifications straight to your personal
            finance dashboard. Track net balance, weekly spending limits, and categorized UPI expenses
            in real time—without typing a single entry.
          </p>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
            {user ? (
              <Link to="/" className="btn-primary w-full px-5 py-2.5 text-base shadow-sm shadow-[#10B981]/20 sm:w-auto">
                Go to Dashboard
              </Link>
            ) : (
              <div className="grid w-full grid-cols-1 gap-3 sm:inline-grid sm:w-auto sm:auto-cols-fr sm:grid-flow-col">
                <Link to="/signup" className="btn-primary whitespace-nowrap px-5 py-2.5 text-base shadow-sm shadow-[#10B981]/20">
                  Create free account
                </Link>
                <Link to="/login" className="btn-ghost whitespace-nowrap px-5 py-2.5 text-base">
                  Sign in
                </Link>
              </div>
            )}
            {apkUrl && (
              <a
                href={apkUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#124E3B] bg-[#0E2E24] px-4 py-2.5 text-sm font-medium text-[#10B981] transition hover:bg-[#124E3B] sm:w-auto"
              >
                Download FinDos APK
              </a>
            )}
          </div>

          <p className="text-xs text-[#64748B]">
            OTPs, PINs, and payment requests are filtered on-device before anything leaves your phone.
          </p>
        </div>

        {/* Interactive Preview Mockup */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-[#1F2A38] bg-[#131A24] p-5 shadow-2xl shadow-black/40">
            <div className="mb-4 flex items-center justify-between border-b border-[#1F2A38] pb-3">
              <div className="flex items-center gap-2">
                <FinDosLogo size="sm" />
                <span className="text-xs text-[#64748B]">· Overview</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#124E3B] bg-[#0E2E24] px-2.5 py-1 text-xs font-medium text-[#10B981]">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                Auto-Sync Active
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-4">
                <p className="text-xs text-[#94A3B8]">Net account balance</p>
                <p className="mt-1 text-2xl font-bold text-[#F8FAFC]">₹42,611.00</p>
              </div>
              <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[#94A3B8]">Weekly margin left</p>
                  <span className="rounded-full border border-[#124E3B] bg-[#0E2E24] px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                    On track
                  </span>
                </div>
                <p className="mt-1 text-2xl font-bold text-[#10B981]">₹1,711.00</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#1F2A38]">
                  <div className="h-full w-2/5 rounded-full bg-[#10B981]" />
                </div>
              </div>
            </div>

            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="mt-4 space-y-2"
            >
              <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Live captured notifications</p>
              {PREVIEW_TXNS.map((t) => (
                <motion.div
                  key={t.name + t.amount}
                  variants={staggerItem}
                  whileHover={{ x: 2 }}
                  className="flex items-center justify-between rounded-xl border border-[#1F2A38] bg-[#0F1620] px-3 py-2 text-sm transition-colors hover:border-[#2C3C52]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#F8FAFC]">{t.name}</p>
                    <p className="text-[11px] text-[#64748B]">{t.app}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${t.badge}`}>{t.cat}</span>
                    <span className={`font-semibold tabular-nums ${t.credit ? 'text-[#10B981]' : 'text-[#F87171]'}`}>
                      {t.amount}
                    </span>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-t border-[#1F2A38] bg-[#0F1620] py-14">
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-[#F8FAFC]">Up and running in 2 minutes</h2>
            <p className="mt-1 text-sm text-[#94A3B8]">No bank passwords, no SMS scraping permissions, no manual spreadsheets.</p>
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
              <motion.div
                key={item.step}
                variants={fadeInUp}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.2 }}
                className="card-dark space-y-2 transition-colors hover:border-[#2C3C52]"
              >
                <span className="inline-block rounded-lg border border-[#124E3B] bg-[#0E2E24] px-2.5 py-1 text-xs font-bold text-[#10B981]">
                  STEP {item.step}
                </span>
                <h3 className="text-base font-semibold text-[#F8FAFC]">{item.title}</h3>
                <p className="text-sm text-[#94A3B8]">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Supported apps */}
      <section id="security" className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card-dark space-y-3">
            <h3 className="text-lg font-semibold text-[#F8FAFC]">Built for privacy &amp; accuracy</h3>
            <ul className="space-y-2 text-sm text-[#94A3B8]">
              <li>• <strong className="text-[#F8FAFC]">On-device OTP shield:</strong> OTPs, PINs, and verification codes are blocked before leaving your phone.</li>
              <li>• <strong className="text-[#F8FAFC]">Smart 2-minute dedup:</strong> If both Google Pay and your bank SMS notify for the same payment, FinDos logs it only once.</li>
              <li>• <strong className="text-[#F8FAFC]">Revocable device keys:</strong> Each phone gets a unique `upik_` key you can revoke or delete anytime.</li>
              <li>• <strong className="text-[#F8FAFC]">Offline retry queue:</strong> Android WorkManager queues alerts when you are offline and syncs automatically when back online.</li>
            </ul>
          </div>

          <div id="apps" className="card-dark space-y-3">
            <h3 className="text-lg font-semibold text-[#F8FAFC]">Works with your favorite Indian apps</h3>
            <p className="text-sm text-[#94A3B8]">
              Captures alerts across major UPI apps, OEM SMS apps (Google, Samsung, Xiaomi, OnePlus, Vivo), and bank notifications:
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {SUPPORTED_APPS.map((app) => (
                <span key={app} className="rounded-full border border-[#243142] bg-[#0F1620] px-3 py-1 text-xs font-medium text-[#CBD5E1]">
                  {app}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <Footer />

      <AnimatePresence>
        {showAccount && <AccountModal key="landing-account" onClose={() => setShowAccount(false)} />}
        {showHelp && <HelpModal key="landing-help" onClose={() => setShowHelp(false)} />}
        {showFeedback && <FeedbackModal key="landing-feedback" onClose={() => setShowFeedback(false)} />}
      </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
