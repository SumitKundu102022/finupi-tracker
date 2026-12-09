import { useEffect, useRef, useState } from 'react';
import type { User } from '../lib/types';

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface Props {
  user: User;
  devUnlocked?: boolean;
  devVisible?: boolean;
  onBeforeOpen?: () => void;
  onGoDashboard?: () => void;
  onOpenAccount: () => void;
  onOpenMonthSetup?: () => void;
  onOpenSettings?: () => void;
  onOpenHelp: () => void;
  onOpenFeedback: () => void;
  onToggleDeveloperMode?: () => void;
  onLockDeveloperMode?: () => void;
  onSignOut: () => void;
}

export default function ProfileMenu({
  user,
  devUnlocked = false,
  devVisible = false,
  onBeforeOpen,
  onGoDashboard,
  onOpenAccount,
  onOpenMonthSetup,
  onOpenSettings,
  onOpenHelp,
  onOpenFeedback,
  onToggleDeveloperMode,
  onLockDeveloperMode,
  onSignOut,
}: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => {
          if (!open) onBeforeOpen?.();
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-2.5 text-sm transition hover:bg-slate-50"
      >
        <span className="relative grid h-7 w-7 place-items-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
          {initialsOf(user.name)}
          {devUnlocked && (
            <span
              title="Super Admin Developer Mode active"
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-500"
            />
          )}
        </span>
        <span className="hidden max-w-[110px] truncate text-xs font-medium text-slate-700 sm:inline">
          {user.name}
        </span>
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-slate-400" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-slate-200 bg-white py-2 shadow-xl shadow-slate-200/70"
        >
          <div className="border-b border-slate-100 px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
              {devUnlocked && (
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  Super Admin
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>

          <div className="py-1 text-sm text-slate-700">
            {onGoDashboard && (
              <MenuItem label="Go to Dashboard" onClick={() => { setOpen(false); onGoDashboard(); }} />
            )}
            <MenuItem label="Edit account details" onClick={() => { setOpen(false); onOpenAccount(); }} />
            {onOpenMonthSetup && (
              <MenuItem label="Edit month setup" onClick={() => { setOpen(false); onOpenMonthSetup(); }} />
            )}
            {onOpenSettings && (
              <MenuItem label="Settings" onClick={() => { setOpen(false); onOpenSettings(); }} />
            )}
            <MenuItem label="Help" onClick={() => { setOpen(false); onOpenHelp(); }} />
            <MenuItem label="Send feedback" onClick={() => { setOpen(false); onOpenFeedback(); }} />
          </div>

          {onToggleDeveloperMode && (
            <div className="border-t border-slate-100 py-1 text-sm">
              <div className="flex items-center justify-between px-4 py-2 hover:bg-slate-50">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setOpen(false); onToggleDeveloperMode(); }}
                  className="flex flex-1 items-center justify-between gap-2 text-left text-slate-700"
                >
                  <span>Developer mode</span>
                  {devUnlocked ? (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${devVisible ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                      {devVisible ? 'On' : 'Off'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      PIN
                    </span>
                  )}
                </button>
                {devUnlocked && onLockDeveloperMode && (
                  <button
                    type="button"
                    onClick={() => { setOpen(false); onLockDeveloperMode(); }}
                    title="Lock Super Admin Developer Mode"
                    className="ml-2 text-xs text-slate-400 hover:text-red-600"
                  >
                    Lock
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onSignOut(); }}
              className="block w-full px-4 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="block w-full px-4 py-2 text-left transition hover:bg-slate-50 hover:text-slate-900"
    >
      {label}
    </button>
  );
}
