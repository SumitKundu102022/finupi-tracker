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
  const [readIds, setReadIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('findos_read_alerts') || '[]'); } catch { return []; }
  });

  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) setAlertsOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setAlertsOpen(false); }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Derive Auto-Sync status from active device keys
  const syncStatus = useMemo(() => {
    if (syncError) {
      return { dot: 'bg-red-500', pill: 'bg-red-50 text-red-700 border-red-200', label: 'Sync Offline', sub: syncError };
    }
    const active = deviceKeys.filter((k) => !k.revoked_at);
    const used = active
      .filter((k) => k.last_used_at)
      .sort((a, b) => new Date(b.last_used_at!).getTime() - new Date(a.last_used_at!).getTime());

    if (used.length > 0) {
      const latest = used[0];
      return {
        dot: 'bg-emerald-500 animate-pulse',
        pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        label: 'Auto-Sync Active',
        sub: `${latest.label} · ${relativeTime(latest.last_used_at!)}`,
      };
    }
    if (active.length > 0) {
      return {
        dot: 'bg-amber-500',
        pill: 'bg-amber-50 text-amber-800 border-amber-200',
        label: 'Waiting for Phone',
        sub: `${active.length} key created · scan QR in FinDos`,
      };
    }
    return {
      dot: 'bg-slate-400',
      pill: 'bg-slate-100 text-slate-600 border-slate-200',
      label: 'Sync Not Paired',
      sub: 'Create a FinDos phone sync key below',
    };
  }, [deviceKeys, syncError]);

  // Real-time actionable alerts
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
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Left: Brand + Overview */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onOverviewClick}
            className="focus:outline-none"
          >
            <FinDosLogo size="sm" />
          </button>
          <nav
            className="flex items-center gap-1"
            aria-label="Dashboard navigation"
          >
            <Link
              to="/welcome"
              className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 sm:text-sm"
            >
              Smart UPI &amp; Expense Tracker
            </Link>
          </nav>
        </div>

        {/* Right: Month Switcher, Auto-Sync Pill, Alerts Bell, Profile Avatar Menu */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Month Switcher */}
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700">
            <svg
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4 text-slate-400"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z"
                clipRule="evenodd"
              />
            </svg>
            <span className="sr-only">Month</span>
            <select
              aria-label="Select month"
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-slate-800 outline-none"
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>

          {/* Auto-Sync Status Pill */}
          <button
            type="button"
            onClick={() => scrollTo("phone-sync-section")}
            title={syncStatus.sub}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition hover:opacity-90 ${syncStatus.pill}`}
          >
            <span className={`h-2 w-2 rounded-full ${syncStatus.dot}`} />
            <span className="hidden md:inline">{syncStatus.label}</span>
            <span className="md:hidden">Sync</span>
          </button>

          {/* Alerts Bell */}
          <div className="relative" ref={alertsRef}>
            <button
              type="button"
              onClick={() => {
                setAlertsOpen((v) => !v);
              }}
              aria-label="Notifications and alerts"
              className="relative grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
                />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {alertsOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-200/70">
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Alerts
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                {alerts.length === 0 ? (
                  <p className="py-5 text-center text-xs text-slate-400">
                    All caught up! No active alerts.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {alerts.map((a) => {
                      const toneBar =
                        a.tone === "red"
                          ? "border-l-red-500 bg-red-50/50"
                          : a.tone === "amber"
                            ? "border-l-amber-500 bg-amber-50/50"
                            : "border-l-indigo-500 bg-indigo-50/40";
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
                              <span className="text-xs font-semibold text-slate-900">
                                {a.title}
                              </span>
                              {isUnread && (
                                <span className="h-2 w-2 rounded-full bg-indigo-600" />
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">
                              {a.detail}
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Profile Icon Menu (Avatar) */}
          <ProfileMenu
            user={user}
            devUnlocked={devUnlocked}
            devVisible={devVisible}
            onBeforeOpen={() => setAlertsOpen(false)}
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
      </div>
    </header>
  );
}
