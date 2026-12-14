import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { inr, monthLabel } from '../lib/format';
import { EASE_OUT, SNAPPY_SPRING, scalePopover, tactileProps } from '../lib/motion';
import type { Dashboard, DeviceKey, User } from '../lib/types';
import FinDosLogo from './FinDosLogo';
import MobileDrawer, { HamburgerButton } from './MobileDrawer';
import ProfileMenu, { initialsOf } from './ProfileMenu';

export interface NavAlert {
  id: string;
  tone: 'red' | 'amber' | 'indigo';
  title: string;
  detail: string;
  targetId?: string;
  action?: () => void;
}

interface Props {
  user: User;
  selectedMonth: string;
  availableMonths: string[];
  onSelectMonth: (m: string) => void;
  dashboard: Dashboard | null;
  deviceKeys: DeviceKey[];
  syncError: string | null;
  devUnlocked: boolean;
  devVisible: boolean;
  onOverviewClick: () => void;
  onOpenAccount: () => void;
  onOpenMonthSetup: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenFeedback: () => void;
  onToggleDeveloperMode: () => void;
  onLockDeveloperMode: () => void;
  onSignOut: () => void;
}

function relativeTime(iso: string) {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function Navbar({
  user,
  selectedMonth,
  availableMonths,
  onSelectMonth,
  dashboard,
  deviceKeys,
  syncError,
  devUnlocked,
  devVisible,
  onOverviewClick,
  onOpenAccount,
  onOpenMonthSetup,
  onOpenSettings,
  onOpenHelp,
  onOpenFeedback,
  onToggleDeveloperMode,
  onLockDeveloperMode,
  onSignOut,
}: Props) {
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [monthOpen, setMonthOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMonthsOpen, setMobileMonthsOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<'overview' | 'transactions' | 'phone-sync'>('overview');
  const [readIds, setReadIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('findos_read_alerts') || '[]'); } catch { return []; }
  });

  const alertsRef = useRef<HTMLDivElement>(null);
  const monthRef = useRef<HTMLDivElement>(null);

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    setMobileMonthsOpen(false);
  }, []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) setAlertsOpen(false);
      if (monthRef.current && !monthRef.current.contains(e.target as Node)) setMonthOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAlertsOpen(false);
        setMonthOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const syncStatus = useMemo(() => {
    if (syncError) {
      return {
        dot: 'bg-[#EF4444]',
        pill: 'border border-[#4C1D24] bg-[#2A161B] text-[#F87171]',
        label: 'Sync Offline',
        shortLabel: 'Offline',
        sub: syncError,
      };
    }
    const active = deviceKeys.filter((k) => !k.revoked_at);
    const effectiveState = (k: DeviceKey) => k.sync_state ?? (k.last_used_at ? 'active' : 'waiting');
    const sortByRecent = (a: DeviceKey, b: DeviceKey) =>
      new Date(b.sync_state_at || b.last_used_at || b.created_at).getTime() -
      new Date(a.sync_state_at || a.last_used_at || a.created_at).getTime();

    const live = active.filter((k) => effectiveState(k) === 'active').sort(sortByRecent);
    if (live.length > 0) {
      const latest = live[0];
      const ts = latest.last_used_at || latest.sync_state_at || latest.created_at;
      return {
        dot: 'bg-[#10B981] animate-pulse',
        pill: 'border border-[#124E3B] bg-[#0E2E24] text-[#10B981]',
        label: 'Auto-Sync Active',
        shortLabel: 'Synced',
        sub: `${latest.label} · ${relativeTime(ts)}`,
      };
    }

    const paused = active.filter((k) => effectiveState(k) === 'paused').sort(sortByRecent);
    if (paused.length > 0) {
      const latest = paused[0];
      const ts = latest.sync_state_at || latest.last_used_at || latest.created_at;
      return {
        dot: 'bg-[#F59E0B]',
        pill: 'border border-[#523C14] bg-[#282112] text-[#F59E0B]',
        label: 'Sync Paused',
        shortLabel: 'Paused',
        sub: `${latest.label} · notification access paused (${relativeTime(ts)})`,
      };
    }

    const waiting = active.filter((k) => effectiveState(k) === 'waiting').sort(sortByRecent);
    if (waiting.length > 0) {
      return {
        dot: 'bg-[#F59E0B]',
        pill: 'border border-[#523C14] bg-[#282112] text-[#F59E0B]',
        label: 'Waiting for Phone',
        shortLabel: 'Waiting',
        sub: `${waiting.length} key created · scan QR in FinDos`,
      };
    }

    const latestRevokedAt = deviceKeys
      .filter((k) => Boolean(k.revoked_at))
      .reduce((max, k) => Math.max(max, new Date(k.revoked_at!).getTime()), 0);

    const disconnected = active.filter((k) => effectiveState(k) === 'disconnected').sort(sortByRecent);
    if (disconnected.length > 0) {
      const latest = disconnected[0];
      const ts = latest.sync_state_at || latest.last_used_at || latest.created_at;
      const disconnectedAt = new Date(ts).getTime();
      if (disconnectedAt > latestRevokedAt) {
        return {
          dot: 'bg-[#EF4444]',
          pill: 'border border-[#4C1D24] bg-[#2A161B] text-[#F87171]',
          label: 'Phone Disconnected',
          shortLabel: 'Disconnected',
          sub: `${latest.label} · disconnected ${relativeTime(ts)}`,
        };
      }
    }

    return {
      dot: 'bg-[#64748B]',
      pill: 'border border-[#243142] bg-[#18212E] text-[#94A3B8]',
      label: 'Sync Not Paired',
      shortLabel: 'No Sync',
      sub: 'Create a FinDos phone sync key below',
    };
  }, [deviceKeys, syncError]);

  const alerts = useMemo<NavAlert[]>(() => {
    const list: NavAlert[] = [];
    const w = dashboard?.kpis?.weekly;
    if (w?.state === 'exceeded') {
      const over = w.remaining < 0 ? Math.abs(w.remaining) : 0;
      list.push({
        id: `weekly-exceeded-${dashboard?.month_year}-${w.week_start}`,
        tone: 'red',
        title: 'Weekly margin exceeded',
        detail: over > 0
          ? `Spent ${inr(over)} more than your ${inr(w.weekly_margin_amount)} weekly limit.`
          : `Reached 100% of your ${inr(w.weekly_margin_amount)} weekly limit.`,
        targetId: 'kpi-section',
      });
    } else if (w?.state === 'warning') {
      list.push({
        id: `weekly-warning-${dashboard?.month_year}-${w.week_start}`,
        tone: 'amber',
        title: 'Nearing weekly limit',
        detail: `${w.percent_used}% used — ${inr(w.remaining)} remaining this week.`,
        targetId: 'kpi-section',
      });
    }
    if (dashboard?.needs_setup) {
      list.push({
        id: `setup-${dashboard.month_year}`,
        tone: 'indigo',
        title: `Set up ${monthLabel(dashboard.month_year)}`,
        detail: 'Add your starting balance and weekly limit to compute KPIs.',
        action: onOpenMonthSetup,
      });
    }
    const activeKeys = deviceKeys.filter((k) => !k.revoked_at);
    const activeState = (k: DeviceKey) => k.sync_state ?? (k.last_used_at ? 'active' : 'waiting');
    if (activeKeys.length === 0) {
      list.push({
        id: 'no-device-key',
        tone: 'amber',
        title: 'Pair FinDos on Android',
        detail: 'Create a phone sync key so UPI notifications log automatically.',
        targetId: 'phone-sync-section',
      });
    } else if (!activeKeys.some((k) => activeState(k) === 'active')) {
      if (activeKeys.some((k) => activeState(k) === 'paused')) {
        list.push({
          id: 'sync-paused',
          tone: 'amber',
          title: 'Notifications paused in FinDos',
          detail: 'Grant Notification access in FinDos on Android to resume auto-sync.',
          targetId: 'phone-sync-section',
        });
      } else if (activeKeys.every((k) => activeState(k) === 'disconnected')) {
        const latestRevokedAt = deviceKeys
          .filter((k) => Boolean(k.revoked_at))
          .reduce((max, k) => Math.max(max, new Date(k.revoked_at!).getTime()), 0);
        const latestDisconnectedAt = activeKeys.reduce(
          (max, k) => Math.max(max, new Date(k.sync_state_at || k.last_used_at || k.created_at).getTime()),
          0
        );
        if (latestDisconnectedAt > latestRevokedAt) {
          list.push({
            id: 'sync-disconnected',
            tone: 'red',
            title: 'Phone disconnected',
            detail: 'Reconnect in FinDos on Android or create a new sync key below.',
            targetId: 'phone-sync-section',
          });
        } else {
          list.push({
            id: 'no-device-key',
            tone: 'amber',
            title: 'Pair FinDos on Android',
            detail: 'Create a phone sync key so UPI notifications log automatically.',
            targetId: 'phone-sync-section',
          });
        }
      }
    }
    if ((dashboard?.uncategorized_count ?? 0) > 0) {
      const n = dashboard!.uncategorized_count!;
      list.push({
        id: `uncat-${dashboard?.month_year}-${n}`,
        tone: 'indigo',
        title: `${n} uncategorized transaction${n === 1 ? '' : 's'}`,
        detail: 'Review entries marked "Other" and assign a category inline.',
        targetId: 'transactions-section',
      });
    }
    return list;
  }, [dashboard, deviceKeys, onOpenMonthSetup]);

  const unreadCount = alerts.filter((a) => !readIds.includes(a.id)).length;

  const markAllRead = () => {
    const next = Array.from(new Set([...readIds, ...alerts.map((a) => a.id)]));
    setReadIds(next);
    localStorage.setItem('findos_read_alerts', JSON.stringify(next));
  };

  const scrollTo = (id?: string) => {
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const runAfterDrawerClose = (action: () => void) => {
    closeMobileMenu();
    setTimeout(action, 60);
  };

  const months = availableMonths.length ? availableMonths : [selectedMonth];

  return (
    <>
      <div className="sticky top-0 z-30 bg-[#0B1018]/90 pt-3 backdrop-blur">
        <div className="mx-auto max-w-6xl px-3 sm:px-4">
          <header className="relative flex items-center justify-between gap-2 rounded-2xl border border-[#1F2A38] bg-[#131A24] px-3 py-2 shadow-lg shadow-black/25 sm:gap-3 sm:px-5 lg:rounded-full lg:py-2.5">
            {/* Left: FinDos Logo */}
            <button
              type="button"
              onClick={() => { setActiveNav('overview'); onOverviewClick(); }}
              className="shrink-0 focus:outline-none"
            >
              <FinDosLogo size="sm" />
            </button>

            {/* Center (Desktop): Pill Navigation + Month Switcher */}
            <nav className="hidden items-center gap-1 lg:flex xl:gap-1.5" aria-label="Dashboard navigation">
              {(() => {
                const isOverview = activeNav !== 'transactions';
                const isTransactions = activeNav === 'transactions';
                return (
                  <>
                    <motion.button
                      type="button"
                      onClick={() => { setActiveNav('overview'); onOverviewClick(); }}
                      {...tactileProps()}
                      className={`relative whitespace-nowrap rounded-full px-3.5 py-2 text-xs transition-colors xl:px-4 ${
                        isOverview
                          ? 'font-semibold text-[#052E16]'
                          : 'border border-[#243142] bg-[#18212E] font-medium text-[#CBD5E1] hover:bg-[#1F2A38] hover:text-[#F8FAFC]'
                      }`}
                    >
                      {isOverview && (
                        <motion.span
                          layoutId="activeNavIndicator"
                          transition={SNAPPY_SPRING}
                          className="absolute inset-0 rounded-full bg-[#10B981] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">Overview</span>
                    </motion.button>

                    <Link
                      to="/welcome"
                      className="whitespace-nowrap rounded-full border border-[#243142] bg-[#18212E] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition hover:bg-[#1F2A38] hover:text-[#F8FAFC] xl:px-3.5"
                    >
                      Smart UPI &amp; Expense Tracker
                    </Link>

                    <motion.button
                      type="button"
                      onClick={() => { setActiveNav('transactions'); scrollTo('transactions-section'); }}
                      {...tactileProps()}
                      className={`relative whitespace-nowrap rounded-full px-3 py-2 text-xs transition-colors xl:px-3.5 ${
                        isTransactions
                          ? 'font-semibold text-[#052E16]'
                          : 'border border-[#243142] bg-[#18212E] font-medium text-[#CBD5E1] hover:bg-[#1F2A38] hover:text-[#F8FAFC]'
                      }`}
                    >
                      {isTransactions && (
                        <motion.span
                          layoutId="activeNavIndicator"
                          transition={SNAPPY_SPRING}
                          className="absolute inset-0 rounded-full bg-[#10B981] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">Transactions</span>
                    </motion.button>
                  </>
                );
              })()}

              {/* Custom Pill Month Switcher */}
              <div className="relative" ref={monthRef}>
                <motion.button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={monthOpen}
                  onClick={() => { setMonthOpen((v) => !v); setAlertsOpen(false); }}
                  {...tactileProps()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#243142] bg-[#18212E] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#1F2A38] hover:text-[#F8FAFC] xl:px-3.5"
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true">
                    <path fillRule="evenodd" d="M5.75 2a.75.75 0 01.75.75V4h7V2.75a.75.75 0 011.5 0V4h.25A2.75 2.75 0 0118 6.75v8.5A2.75 2.75 0 0115.25 18H4.75A2.75 2.75 0 012 15.25v-8.5A2.75 2.75 0 014.75 4H5V2.75A.75.75 0 015.75 2zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75z" clipRule="evenodd" />
                  </svg>
                  <span>{selectedMonth ? monthLabel(selectedMonth) : 'Month'}</span>
                  <svg viewBox="0 0 20 20" fill="currentColor" className={`h-3.5 w-3.5 text-[#64748B] transition-transform duration-150 ${monthOpen ? 'rotate-180' : ''}`} aria-hidden="true">
                    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                  </svg>
                </motion.button>

                <AnimatePresence>
                  {monthOpen && (
                    <motion.div
                      key="month-popover"
                      role="listbox"
                      aria-label="Select month"
                      variants={scalePopover}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      style={{ transformOrigin: 'top left' }}
                      className="absolute left-0 z-40 mt-2 w-48 rounded-2xl border border-[#1F2A38] bg-[#131A24] p-1.5 shadow-2xl shadow-black/50"
                    >
                      {months.map((m) => {
                        const active = m === selectedMonth;
                        return (
                          <button
                            key={m}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              onSelectMonth(m);
                              setMonthOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                              active
                                ? 'bg-[#10B981] font-semibold text-[#052E16]'
                                : 'font-medium text-[#CBD5E1] hover:bg-[#18212E] hover:text-[#F8FAFC]'
                            }`}
                          >
                            <span>{monthLabel(m)}</span>
                            {active && <span>✓</span>}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </nav>

            {/* Right: Auto-Sync Pill, Settings (Desktop), Alerts Bell, Profile (Desktop) / Hamburger (Mobile) */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <motion.button
                type="button"
                onClick={() => { setAlertsOpen(false); setMonthOpen(false); setActiveNav('phone-sync'); scrollTo('phone-sync-section'); }}
                title={syncStatus.sub}
                {...tactileProps()}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 sm:px-3 ${syncStatus.pill}`}
              >
                <span className={`h-2 w-2 rounded-full ${syncStatus.dot}`} />
                <span className="hidden xl:inline">{syncStatus.label}</span>
                <span className="xl:hidden">{syncStatus.shortLabel}</span>
              </motion.button>

              <motion.button
                type="button"
                onClick={onOpenSettings}
                aria-label="Settings"
                title="Settings"
                {...tactileProps()}
                className="hidden h-9 w-9 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#94A3B8] transition-colors hover:bg-[#1F2A38] hover:text-[#F8FAFC] lg:grid"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-[18px] w-[18px]" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </motion.button>

              {/* Alerts Bell */}
              <div className="sm:relative" ref={alertsRef}>
                <motion.button
                  type="button"
                  onClick={() => { setAlertsOpen((v) => !v); setMonthOpen(false); }}
                  aria-label="Notifications and alerts"
                  aria-expanded={alertsOpen}
                  {...tactileProps()}
                  className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#94A3B8] transition-colors hover:bg-[#1F2A38] hover:text-[#F8FAFC]"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-[18px] w-[18px]" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
                  </svg>
                  <AnimatePresence>
                    {unreadCount > 0 && (
                      <motion.span
                        key="unread-badge"
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.6, opacity: 0 }}
                        transition={SNAPPY_SPRING}
                        className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[1rem] place-items-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white"
                      >
                        {unreadCount}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>

                <AnimatePresence>
                  {alertsOpen && (
                    <motion.div
                      key="alerts-popover"
                      variants={scalePopover}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      style={{ transformOrigin: 'top right' }}
                      className="absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl border border-[#1F2A38] bg-[#131A24] p-3 shadow-2xl shadow-black/50 sm:left-auto sm:right-0 sm:w-80"
                    >
                      <div className="mb-2 flex items-center justify-between border-b border-[#1F2A38] pb-2">
                        <span className="text-sm font-semibold text-[#F8FAFC]">Alerts</span>
                        {unreadCount > 0 && (
                          <button type="button" onClick={markAllRead} className="text-xs font-medium text-[#10B981] hover:underline">
                            Mark all read
                          </button>
                        )}
                      </div>
                      {alerts.length === 0 ? (
                        <p className="py-5 text-center text-xs text-[#64748B]">All caught up! No active alerts.</p>
                      ) : (
                        <ul className="space-y-2">
                          {alerts.map((a) => {
                            const toneBar =
                              a.tone === 'red'
                                ? 'border-l-[#EF4444] bg-[#2A161B]/60'
                                : a.tone === 'amber'
                                ? 'border-l-[#F59E0B] bg-[#282112]/60'
                                : 'border-l-[#10B981] bg-[#0E2E24]/60';
                            const isUnread = !readIds.includes(a.id);
                            return (
                              <motion.li key={a.id} layout="position">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAlertsOpen(false);
                                    if (a.action) a.action();
                                    else scrollTo(a.targetId);
                                  }}
                                  className={`w-full rounded-xl border border-[#1F2A38] border-l-4 p-2.5 text-left transition hover:bg-[#18212E] ${toneBar}`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-[#F8FAFC]">{a.title}</span>
                                    {isUnread && <span className="h-2 w-2 rounded-full bg-[#10B981]" />}
                                  </div>
                                  <p className="mt-0.5 text-xs text-[#94A3B8]">{a.detail}</p>
                                </button>
                              </motion.li>
                            );
                          })}
                        </ul>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Desktop Profile Avatar Menu */}
              <div className="hidden lg:block">
                <ProfileMenu
                  user={user}
                  devUnlocked={devUnlocked}
                  devVisible={devVisible}
                  onBeforeOpen={() => { setAlertsOpen(false); setMonthOpen(false); }}
                  onOpenAccount={onOpenAccount}
                  onOpenMonthSetup={onOpenMonthSetup}
                  onOpenSettings={onOpenSettings}
                  onOpenHelp={onOpenHelp}
                  onOpenFeedback={onOpenFeedback}
                  onToggleDeveloperMode={onToggleDeveloperMode}
                  onLockDeveloperMode={onLockDeveloperMode}
                  onSignOut={onSignOut}
                />
              </div>

              {/* Mobile / Compact Screen Hamburger Button (Right Side) */}
              <HamburgerButton
                open={mobileMenuOpen}
                controls="dashboard-mobile-drawer"
                onClick={() => { setAlertsOpen(false); setMonthOpen(false); setMobileMenuOpen(true); }}
                className="lg:hidden"
              />
            </div>
          </header>
        </div>
      </div>

      {/* Responsive Right Slide-Over Drawer for Mobile / Small Screens */}
      <MobileDrawer
        id="dashboard-mobile-drawer"
        open={mobileMenuOpen}
        onClose={closeMobileMenu}
        expandMediaQuery="(min-width: 1024px)"
        ariaLabel="Dashboard navigation menu"
        header={<FinDosLogo size="sm" />}
        footer={
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 px-2 pb-1">
              <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#10B981] text-xs font-bold text-[#052E16]">
                {initialsOf(user.name)}
                {devUnlocked && (
                  <span
                    title="Super Admin Developer Mode active"
                    className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#131A24] bg-[#F59E0B]"
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-[#F8FAFC]">{user.name}</p>
                  {devUnlocked && (
                    <span className="shrink-0 rounded-full border border-[#523C14] bg-[#282112] px-1.5 py-0.5 text-[10px] font-semibold text-[#F59E0B]">
                      Admin
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-[#94A3B8]">{user.email}</p>
              </div>
            </div>

            <div className="space-y-0.5 text-sm">
              <button
                type="button"
                onClick={() => { closeMobileMenu(); onOpenAccount(); }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
              >
                <span>Edit account details</span>
              </button>
              <button
                type="button"
                onClick={() => { closeMobileMenu(); onOpenMonthSetup(); }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
              >
                <span>Edit month setup</span>
              </button>
              <button
                type="button"
                onClick={() => { closeMobileMenu(); onOpenSettings(); }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
              >
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => { closeMobileMenu(); onOpenHelp(); }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
              >
                <span>Help</span>
              </button>
              <button
                type="button"
                onClick={() => { closeMobileMenu(); onOpenFeedback(); }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
              >
                <span>Send feedback</span>
              </button>

              <div className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[#18212E]">
                <button
                  type="button"
                  onClick={() => { closeMobileMenu(); onToggleDeveloperMode(); }}
                  className="flex flex-1 items-center justify-between gap-2 text-left text-[#CBD5E1] hover:text-[#F8FAFC]"
                >
                  <span>Developer mode</span>
                  {devUnlocked ? (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${devVisible ? 'border border-[#523C14] bg-[#282112] text-[#F59E0B]' : 'bg-[#18212E] text-[#94A3B8]'}`}>
                      {devVisible ? 'On' : 'Off'}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#18212E] px-2 py-0.5 text-[11px] font-medium text-[#94A3B8]">
                      PIN
                    </span>
                  )}
                </button>
                {devUnlocked && (
                  <button
                    type="button"
                    onClick={() => { closeMobileMenu(); onLockDeveloperMode(); }}
                    className="ml-2 text-xs text-[#64748B] hover:text-[#F87171]"
                  >
                    Lock
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => { closeMobileMenu(); onSignOut(); }}
                className="mt-1 flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium text-[#F87171] transition hover:bg-[#2A161B]"
              >
                Sign out
              </button>
            </div>
          </div>
        }
      >
        <nav className="space-y-1" aria-label="Mobile dashboard navigation">
          {([
            { id: 'overview', label: 'Overview', onSelect: () => { setActiveNav('overview'); runAfterDrawerClose(onOverviewClick); } },
          ] as const).map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onSelect}
                className={`relative flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-[15px] transition-colors ${
                  active
                    ? 'font-semibold text-[#10B981]'
                    : 'font-medium text-[#CBD5E1] hover:bg-[#18212E] hover:text-[#F8FAFC]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeMobileNavIndicator"
                    transition={SNAPPY_SPRING}
                    className="absolute inset-0 rounded-xl bg-[#0E2E24]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}

          <Link
            to="/welcome"
            onClick={closeMobileMenu}
            className="flex w-full items-center rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
          >
            Smart UPI &amp; Expense Tracker
          </Link>

          <button
            type="button"
            onClick={() => { setActiveNav('transactions'); runAfterDrawerClose(() => scrollTo('transactions-section')); }}
            className={`relative flex w-full items-center rounded-xl px-3.5 py-2.5 text-left text-[15px] transition-colors ${
              activeNav === 'transactions'
                ? 'font-semibold text-[#10B981]'
                : 'font-medium text-[#CBD5E1] hover:bg-[#18212E] hover:text-[#F8FAFC]'
            }`}
          >
            {activeNav === 'transactions' && (
              <motion.span
                layoutId="activeMobileNavIndicator"
                transition={SNAPPY_SPRING}
                className="absolute inset-0 rounded-xl bg-[#0E2E24]"
              />
            )}
            <span className="relative z-10">Transactions</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveNav('phone-sync'); runAfterDrawerClose(() => scrollTo('phone-sync-section')); }}
            className={`relative flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-[15px] transition-colors ${
              activeNav === 'phone-sync'
                ? 'font-semibold text-[#10B981]'
                : 'font-medium text-[#CBD5E1] hover:bg-[#18212E] hover:text-[#F8FAFC]'
            }`}
          >
            {activeNav === 'phone-sync' && (
              <motion.span
                layoutId="activeMobileNavIndicator"
                transition={SNAPPY_SPRING}
                className="absolute inset-0 rounded-xl bg-[#0E2E24]"
              />
            )}
            <span className="relative z-10">Phone Sync</span>
            <span className={`relative z-10 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${syncStatus.pill}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${syncStatus.dot}`} />
              {syncStatus.shortLabel}
            </span>
          </button>

          <div className="pt-1">
            <button
              type="button"
              aria-expanded={mobileMonthsOpen}
              onClick={() => setMobileMonthsOpen((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium text-[#CBD5E1] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
            >
              <span>Month</span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8]">
                <span>{selectedMonth ? monthLabel(selectedMonth) : 'Select'}</span>
                <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 transition-transform duration-150 ${mobileMonthsOpen ? 'rotate-180' : ''}`} aria-hidden="true">
                  <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                </svg>
              </span>
            </button>

            <AnimatePresence initial={false}>
              {mobileMonthsOpen && (
                <motion.div
                  key="mobile-months"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto', transition: { duration: 0.2, ease: EASE_OUT } }}
                  exit={{ opacity: 0, height: 0, transition: { duration: 0.15 } }}
                  className="mt-1 space-y-1 overflow-hidden rounded-xl border border-[#1F2A38] bg-[#0F1620] p-1.5"
                  role="listbox"
                  aria-label="Select month"
                >
                  {months.map((m) => {
                    const active = m === selectedMonth;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onSelectMonth(m);
                          closeMobileMenu();
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                          active
                            ? 'bg-[#10B981] font-semibold text-[#052E16]'
                            : 'font-medium text-[#CBD5E1] hover:bg-[#18212E] hover:text-[#F8FAFC]'
                        }`}
                      >
                        <span>{monthLabel(m)}</span>
                        {active && <span>✓</span>}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>
      </MobileDrawer>
    </>
  );
}
