import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { inr, monthLabel } from '../lib/format';
import type { Dashboard, DeviceKey, User } from '../lib/types';
import FinDosLogo from './FinDosLogo';
import ProfileMenu from './ProfileMenu';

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
  const [readIds, setReadIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('findos_read_alerts') || '[]'); } catch { return []; }
  });

  const alertsRef = useRef<HTMLDivElement>(null);
  const monthRef = useRef<HTMLDivElement>(null);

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
      return { dot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700', label: 'Sync Offline', sub: syncError };
    }
    const active = deviceKeys.filter((k) => !k.revoked_at);
    const used = active
      .filter((k) => k.last_used_at)
      .sort((a, b) => new Date(b.last_used_at!).getTime() - new Date(a.last_used_at!).getTime());

    if (used.length > 0) {
      const latest = used[0];
      return {
        dot: 'bg-emerald-500 animate-pulse',
        pill: 'bg-emerald-50 text-emerald-700',
        label: 'Auto-Sync Active',
        sub: `${latest.label} · ${relativeTime(latest.last_used_at!)}`,
      };
    }
    if (active.length > 0) {
      return {
        dot: 'bg-amber-500',
        pill: 'bg-amber-50 text-amber-800',
        label: 'Waiting for Phone',
        sub: `${active.length} key created · scan QR in FinDos`,
      };
    }
    return {
      dot: 'bg-slate-400',
      pill: 'bg-slate-100 text-slate-600',
      label: 'Sync Not Paired',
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
    if (deviceKeys.filter((k) => !k.revoked_at).length === 0) {
      list.push({
        id: 'no-device-key',
        tone: 'amber',
        title: 'Pair FinDos on Android',
        detail: 'Create a phone sync key so UPI notifications log automatically.',
        targetId: 'phone-sync-section',
      });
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

  const months = availableMonths.length ? availableMonths : [selectedMonth];

  return (
    <div className="sticky top-0 z-30 bg-[#F4F5F7]/90 pt-3 backdrop-blur">
      <div className="mx-auto max-w-6xl px-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/75 bg-white px-4 py-2.5 shadow-sm shadow-slate-200/60 sm:rounded-full sm:px-5">
          {/* Left: FinDos Logo */}
          <button type="button" onClick={onOverviewClick} className="focus:outline-none">
            <FinDosLogo size="sm" />
          </button>

          {/* Center: Pill Navigation + Month Switcher */}
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Dashboard navigation">
            <button
              type="button"
              onClick={onOverviewClick}
              className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              Overview
            </button>

            <Link
              to="/welcome"
              className="rounded-full bg-slate-100/90 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200/75 hover:text-slate-900"
            >
              Smart UPI &amp; Expense Tracker
            </Link>

            <button
              type="button"
              onClick={() => scrollTo('transactions-section')}
              className="hidden rounded-full bg-slate-100/90 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200/75 hover:text-slate-900 md:inline-flex"
            >
              Transactions
            </button>

            {/* Custom Pill Month Switcher */}
            <div className="relative" ref={monthRef}>
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={monthOpen}
                onClick={() => { setMonthOpen((v) => !v); setAlertsOpen(false); }}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200/75 hover:text-slate-900"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 text-slate-500" aria-hidden="true">
                  <path fillRule="evenodd" d="M5.75 2a.75.75 0 01.75.75V4h7V2.75a.75.75 0 011.5 0V4h.25A2.75 2.75 0 0118 6.75v8.5A2.75 2.75 0 0115.25 18H4.75A2.75 2.75 0 012 15.25v-8.5A2.75 2.75 0 014.75 4H5V2.75A.75.75 0 015.75 2zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75z" clipRule="evenodd" />
                </svg>
                <span>{selectedMonth ? monthLabel(selectedMonth) : 'Month'}</span>
                <svg viewBox="0 0 20 20" fill="currentColor" className={`h-3.5 w-3.5 text-slate-400 transition-transform ${monthOpen ? 'rotate-180' : ''}`} aria-hidden="true">
                  <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                </svg>
              </button>

              {monthOpen && (
                <div
                  role="listbox"
                  aria-label="Select month"
                  className="absolute left-0 z-40 mt-2 w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-200/80"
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
                            ? 'bg-slate-900 font-semibold text-white'
                            : 'font-medium text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>{monthLabel(m)}</span>
                        {active && <span>✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Right: Auto-Sync Pill, Settings Icon, Alerts Bell, Profile Avatar */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => scrollTo('phone-sync-section')}
              title={syncStatus.sub}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition hover:opacity-90 ${syncStatus.pill}`}
            >
              <span className={`h-2 w-2 rounded-full ${syncStatus.dot}`} />
              <span className="hidden lg:inline">{syncStatus.label}</span>
              <span className="lg:hidden">Sync</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings"
              className="hidden h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900 sm:grid"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-[18px] w-[18px]" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>

            {/* Alerts Bell */}
            <div className="relative" ref={alertsRef}>
              <button
                type="button"
                onClick={() => { setAlertsOpen((v) => !v); setMonthOpen(false); }}
                aria-label="Notifications and alerts"
                className="relative grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-[18px] w-[18px]" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[1rem] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 z-40 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-200/80">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-sm font-semibold text-slate-900">Alerts</span>
                    {unreadCount > 0 && (
                      <button type="button" onClick={markAllRead} className="text-xs font-medium text-indigo-600 hover:underline">
                        Mark all read
                      </button>
                    )}
                  </div>
                  {alerts.length === 0 ? (
                    <p className="py-5 text-center text-xs text-slate-400">All caught up! No active alerts.</p>
                  ) : (
                    <ul className="space-y-2">
                      {alerts.map((a) => {
                        const toneBar =
                          a.tone === 'red'
                            ? 'border-l-rose-500 bg-rose-50/50'
                            : a.tone === 'amber'
                            ? 'border-l-amber-500 bg-amber-50/50'
                            : 'border-l-indigo-500 bg-indigo-50/40';
                        const isUnread = !readIds.includes(a.id);
                        return (
                          <li key={a.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setAlertsOpen(false);
                                if (a.action) a.action();
                                else scrollTo(a.targetId);
                              }}
                              className={`w-full rounded-xl border border-slate-100 border-l-4 p-2.5 text-left transition hover:bg-slate-50 ${toneBar}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">{a.title}</span>
                                {isUnread && <span className="h-2 w-2 rounded-full bg-indigo-600" />}
                              </div>
                              <p className="mt-0.5 text-xs text-slate-600">{a.detail}</p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Profile Avatar Menu */}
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
        </header>
      </div>
    </div>
  );
}
