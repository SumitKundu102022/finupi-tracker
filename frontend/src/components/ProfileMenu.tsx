import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { scalePopover, tactileProps } from '../lib/motion';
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
      <motion.button
        type="button"
        onClick={() => {
          if (!open) onBeforeOpen?.();
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        {...tactileProps()}
        className="flex items-center gap-2 rounded-full border border-[#243142] bg-[#18212E] py-1 pl-1 pr-2.5 text-sm transition-colors hover:bg-[#1F2A38]"
      >
        <span className="relative grid h-7 w-7 place-items-center rounded-full bg-[#10B981] text-xs font-bold text-[#052E16]">
          {initialsOf(user.name)}
          {devUnlocked && (
            <span
              title="Super Admin Developer Mode active"
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#18212E] bg-[#F59E0B]"
            />
          )}
        </span>
        <span className="hidden max-w-[110px] truncate text-xs font-medium text-[#F8FAFC] sm:inline">
          {user.name}
        </span>
        <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 text-[#94A3B8] transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="profile-menu"
            role="menu"
            variants={scalePopover}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-[#1F2A38] bg-[#131A24] py-2 shadow-2xl shadow-black/50"
          >
          <div className="border-b border-[#1F2A38] px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-[#F8FAFC]">{user.name}</p>
              {devUnlocked && (
                <span className="shrink-0 rounded-full border border-[#523C14] bg-[#282112] px-2 py-0.5 text-[10px] font-semibold text-[#F59E0B]">
                  Super Admin
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#94A3B8]">{user.email}</p>
          </div>

          <div className="py-1 text-sm text-[#CBD5E1]">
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
            <div className="border-t border-[#1F2A38] py-1 text-sm">
              <div className="flex items-center justify-between px-4 py-2 hover:bg-[#18212E]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setOpen(false); onToggleDeveloperMode(); }}
                  className="flex flex-1 items-center justify-between gap-2 text-left text-[#CBD5E1] hover:text-[#F8FAFC]"
                >
                  <span>Developer mode</span>
                  {devUnlocked ? (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${devVisible ? 'border border-[#523C14] bg-[#282112] text-[#F59E0B]' : 'bg-[#18212E] text-[#94A3B8]'}`}>
                      {devVisible ? 'On' : 'Off'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#18212E] px-2 py-0.5 text-[11px] font-medium text-[#94A3B8]">
                      PIN
                    </span>
                  )}
                </button>
                {devUnlocked && onLockDeveloperMode && (
                  <button
                    type="button"
                    onClick={() => { setOpen(false); onLockDeveloperMode(); }}
                    title="Lock Super Admin Developer Mode"
                    className="ml-2 text-xs text-[#64748B] hover:text-[#F87171]"
                  >
                    Lock
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="border-t border-[#1F2A38] pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => { setOpen(false); onSignOut(); }}
                className="block w-full px-4 py-2 text-left text-sm font-medium text-[#F87171] hover:bg-[#2A161B]"
              >
                Sign out
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="block w-full px-4 py-2 text-left transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
    >
      {label}
    </button>
  );
}
