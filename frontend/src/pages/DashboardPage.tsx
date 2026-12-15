import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { monthLabel } from '../lib/format';
import { fadeInUp, skeletonCrossfade, staggerContainer, staggerItem, tactileProps } from '../lib/motion';
import type { Dashboard, DeviceKey, MetaInfo } from '../lib/types';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import KpiCards from '../components/KpiCards';
import Charts from '../components/Charts';
import TransactionsTable from '../components/TransactionsTable';
import MonthlySetupModal from '../components/MonthlySetupModal';
import DeviceKeysPanel from '../components/DeviceKeysPanel';
import SimulatorPanel from '../components/SimulatorPanel';
import AccountModal from '../components/AccountModal';
import SettingsModal from '../components/SettingsModal';
import HelpModal from '../components/HelpModal';
import FeedbackModal from '../components/FeedbackModal';
import SuperAdminPinModal from '../components/SuperAdminPinModal';
import ConfirmModal from '../components/ConfirmModal';
import { ChartsSkeleton, KpiCardsSkeleton } from '../components/Skeleton';

const POLL_MS = 10_000;
const DEV_TOKEN_KEY = 'findos_dev_token';
const DEV_VISIBLE_KEY = 'findos_dev_visible';

export default function DashboardPage() {
  const { user, signOut, deleteAccount } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [deviceKeys, setDeviceKeys] = useState<DeviceKey[]>([]);
  const [meta, setMeta] = useState<MetaInfo>({ dev_simulator: false, requires_pin: true, timezone: 'Asia/Kolkata' });
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Settings & Developer Mode state
  const [autoRefresh, setAutoRefresh] = useState(() => localStorage.getItem('findos_auto_refresh') !== '0');
  const [scopeToMonth, setScopeToMonth] = useState(() => localStorage.getItem('findos_scope_month') !== '0');
  const [devToken, setDevToken] = useState<string | null>(() => sessionStorage.getItem(DEV_TOKEN_KEY));
  const [devVisible, setDevVisible] = useState(() => localStorage.getItem(DEV_VISIBLE_KEY) === '1');

  // Modals
  const [editingMonth, setEditingMonth] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const devUnlocked = Boolean(devToken);

  useEffect(() => {
    api<MetaInfo>('/meta').then(setMeta).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    const q = selectedMonth ? `?month=${encodeURIComponent(selectedMonth)}` : '';
    api<Dashboard>(`/dashboard${q}`)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (!selectedMonth) setSelectedMonth(d.month_year);
        setError(null);
      })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [tick, selectedMonth]);

  // Near-real-time: re-poll while tab is visible & refresh promptly when returning to the tab.
  useEffect(() => {
    if (!autoRefresh) return;
    let lastFocusRefresh = 0;
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefresh > 1500) {
        lastFocusRefresh = now;
        refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [refresh, autoRefresh]);

  const handleToggleAutoRefresh = (next: boolean) => {
    setAutoRefresh(next);
    localStorage.setItem('findos_auto_refresh', next ? '1' : '0');
  };

  const handleToggleScopeToMonth = (next: boolean) => {
    setScopeToMonth(next);
    localStorage.setItem('findos_scope_month', next ? '1' : '0');
  };

  const handleToggleDeveloperMode = () => {
    if (!devUnlocked) {
      setShowPinModal(true);
      return;
    }
    const next = !devVisible;
    setDevVisible(next);
    localStorage.setItem(DEV_VISIBLE_KEY, next ? '1' : '0');
  };

  const handlePinUnlocked = (token: string) => {
    setDevToken(token);
    sessionStorage.setItem(DEV_TOKEN_KEY, token);
    setDevVisible(true);
    localStorage.setItem(DEV_VISIBLE_KEY, '1');
    setShowPinModal(false);
  };

  const handleLockDeveloperMode = () => {
    setDevToken(null);
    sessionStorage.removeItem(DEV_TOKEN_KEY);
    setDevVisible(false);
    localStorage.setItem(DEV_VISIBLE_KEY, '0');
  };

  const handleSignOut = async () => {
    handleLockDeveloperMode();
    await signOut();
  };

  const activeMonth = selectedMonth || data?.month_year || '';

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-viewport flex flex-col bg-[#0B1018] text-[#F8FAFC]">
      {user && (
        <Navbar
          user={user}
          selectedMonth={activeMonth}
          availableMonths={data?.available_months ?? (activeMonth ? [activeMonth] : [])}
          onSelectMonth={(m) => setSelectedMonth(m)}
          dashboard={data}
          deviceKeys={deviceKeys}
          syncError={error}
          devUnlocked={devUnlocked}
          devVisible={devVisible}
          onOverviewClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          onOpenAccount={() => setShowAccount(true)}
          onOpenMonthSetup={() => setEditingMonth(true)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenHelp={() => setShowHelp(true)}
          onOpenFeedback={() => setShowFeedback(true)}
          onToggleDeveloperMode={handleToggleDeveloperMode}
          onLockDeveloperMode={handleLockDeveloperMode}
          onSignOut={handleSignOut}
        />
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
              {activeMonth ? `${monthLabel(activeMonth)} Overview` : 'FinDos Overview'}
            </h1>
            <p className="mt-0.5 text-sm text-[#94A3B8]">
              Welcome back, {user?.name}
            </p>
          </div>
          {data && (
            <motion.button
              type="button"
              onClick={() => setEditingMonth(true)}
              {...tactileProps()}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#10B981] px-4 text-xs font-semibold text-[#052E16] shadow-sm transition-colors hover:bg-[#34D399]"
            >
              <span>{data.needs_setup ? '+ Set up month' : 'Edit month setup'}</span>
            </motion.button>
          )}
        </div>

        {error && <p role="alert" className="rounded-2xl border border-[#4C1D24] bg-[#2A161B] px-4 py-2.5 text-sm text-[#F87171]">{error}</p>}

        <AnimatePresence>
          {data?.needs_setup && (
            <motion.div
              key="needs-setup-banner"
              variants={fadeInUp}
              initial="hidden"
              animate="visible"
              exit="exit"
              layout="position"
              className="card-dark flex flex-wrap items-center justify-between gap-3 border-[#124E3B] bg-[#0E2E24]/60"
            >
              <div>
                <h2 className="font-semibold text-[#F8FAFC]">Set up {monthLabel(data.month_year)}</h2>
                <p className="text-sm text-[#94A3B8]">
                  Add your opening balance and weekly spending margin to view KPIs and charts for this month.
                </p>
              </div>
              <motion.button
                type="button"
                onClick={() => setEditingMonth(true)}
                {...tactileProps()}
                className="rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#052E16] transition-colors hover:bg-[#34D399]"
              >
                Set up month
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        <section id="kpi-section" className="space-y-5">
          <AnimatePresence mode="wait">
            {!data && !error ? (
              <motion.div
                key="dashboard-skeleton"
                variants={skeletonCrossfade}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="space-y-5"
              >
                <KpiCardsSkeleton />
                <ChartsSkeleton />
              </motion.div>
            ) : data && !data.needs_setup && data.kpis ? (
              <motion.div
                key={`dashboard-content-${data.month_year}`}
                variants={fadeInUp}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="space-y-5"
              >
                <KpiCards
                  kpis={data.kpis}
                  startingBalance={data.config?.starting_balance}
                  onOpenMonthSetup={() => setEditingMonth(true)}
                  onJumpTransactions={() => scrollToSection('transactions-section')}
                />
                <Charts data={data} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </section>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-5"
        >
          <motion.section id="transactions-section" variants={staggerItem}>
            <TransactionsTable
              refreshKey={tick}
              monthFilter={scopeToMonth && activeMonth ? activeMonth : undefined}
              onChanged={refresh}
            />
          </motion.section>

          <motion.section
            id="phone-sync-section"
            variants={staggerItem}
            layout="position"
            className={`grid gap-4 ${devUnlocked && devVisible ? 'lg:grid-cols-2' : ''}`}
          >
            <motion.div layout="position">
              <DeviceKeysPanel
                refreshKey={tick}
                onKeysChanged={setDeviceKeys}
                showIngestEndpoint={devUnlocked && devVisible}
              />
            </motion.div>
            <AnimatePresence>
              {devUnlocked && devVisible && (
                <motion.div
                  key="simulator-panel"
                  variants={fadeInUp}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  layout="position"
                >
                  <SimulatorPanel
                    devToken={devToken}
                    onIngested={refresh}
                    onAuthExpired={handleLockDeveloperMode}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        </motion.div>
      </main>

      <Footer />

      <AnimatePresence>
        {data?.needs_setup && activeMonth === (data.available_months?.[0] ?? activeMonth) && !editingMonth && (
          <MonthlySetupModal key="auto-month-setup" monthYear={data.month_year} onSaved={refresh} />
        )}
        {editingMonth && data && (
          <MonthlySetupModal
            key="edit-month-setup"
            monthYear={data.month_year}
            initial={data.needs_setup ? undefined : data.config}
            dismissible
            onClose={() => setEditingMonth(false)}
            onSaved={() => { setEditingMonth(false); refresh(); }}
          />
        )}
        {showAccount && <AccountModal key="account-modal" onClose={() => setShowAccount(false)} />}
        {showSettings && (
          <SettingsModal
            key="settings-modal"
            autoRefresh={autoRefresh}
            onToggleAutoRefresh={handleToggleAutoRefresh}
            scopeToMonth={scopeToMonth}
            onToggleScopeToMonth={handleToggleScopeToMonth}
            selectedMonth={activeMonth}
            timezone={meta.timezone}
            dismissible={!showDeleteAccount}
            deleteError={deleteAccountError}
            onRequestDeleteAccount={() => {
              setDeleteAccountError(null);
              setShowDeleteAccount(true);
            }}
            onClose={() => {
              setDeleteAccountError(null);
              setShowSettings(false);
            }}
          />
        )}
        {showHelp && <HelpModal key="help-modal" onClose={() => setShowHelp(false)} />}
        {showFeedback && <FeedbackModal key="feedback-modal" onClose={() => setShowFeedback(false)} />}
        {showPinModal && (
          <SuperAdminPinModal
            key="pin-modal"
            onUnlocked={handlePinUnlocked}
            onClose={() => setShowPinModal(false)}
          />
        )}
      </AnimatePresence>
      <ConfirmModal
        open={showDeleteAccount}
        tone="danger"
        icon={
          <div className="grid h-16 w-16 place-items-center rounded-full bg-[#EF4444]/15">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-[#EF4444]/20 text-[#EF4444]">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 11v5" />
                <circle cx="12" cy="8" r="0.9" fill="currentColor" stroke="none" />
              </svg>
            </div>
          </div>
        }
        title="Delete Account ?"
        message={'Are you sure you want to delete your account?\nThis action is permanent and can not be undone.'}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        busy={deletingAccount}
        onConfirm={async () => {
          setDeletingAccount(true);
          setDeleteAccountError(null);
          try {
            await deleteAccount();
          } catch (err) {
            setDeleteAccountError((err as Error).message);
            setDeletingAccount(false);
            setShowDeleteAccount(false);
          }
        }}
        onCancel={() => {
          if (!deletingAccount) setShowDeleteAccount(false);
        }}
      />
    </div>
  );
}
