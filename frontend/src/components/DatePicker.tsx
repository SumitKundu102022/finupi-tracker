import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { scalePopover } from '../lib/motion';

interface Props {
  label: string;
  value: string; // YYYY-MM-DD or ''
  placeholder?: string;
  min?: string;
  max?: string;
  align?: 'left' | 'right';
  onChange: (value: string) => void;
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function toIso(y: number, mZero: number, d: number) {
  return `${y}-${String(mZero + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseIso(iso: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
}

function formatDisplay(iso: string) {
  const p = parseIso(iso);
  if (!p) return '';
  return new Date(p.y, p.m, p.d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function DatePicker({
  label,
  value,
  placeholder = 'Select date',
  min,
  max,
  align = 'left',
  onChange,
}: Props) {
  const now = new Date();
  const initial = parseIso(value);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initial?.y ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial?.m ?? now.getMonth());
  const wrapRef = useRef<HTMLDivElement>(null);

  const todayIso = toIso(now.getFullYear(), now.getMonth(), now.getDate());

  useEffect(() => {
    const p = parseIso(value);
    if (p) {
      setViewYear(p.y);
      setViewMonth(p.m);
    }
  }, [value]);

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

  const monthTitle = useMemo(
    () => new Date(viewYear, viewMonth, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
    [viewYear, viewMonth]
  );

  // Build Monday-first calendar cells
  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
    const leadingBlanks = (firstDay + 6) % 7; // convert so Mon=0..Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const out: (number | null)[] = Array(leadingBlanks).fill(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  const isDisabled = (iso: string) => Boolean((min && iso < min) || (max && iso > max));

  const pick = (iso: string) => {
    if (isDisabled(iso)) return;
    onChange(iso);
    setOpen(false);
  };

  const display = formatDisplay(value);

  return (
    <div ref={wrapRef} className="relative">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
        {label}
      </span>
      <div className="relative">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`flex h-10 w-full items-center rounded-xl border bg-[#131A24] pl-9 pr-8 text-left text-sm outline-none transition ${
            open
              ? 'border-[#10B981] ring-4 ring-[#10B981]/15'
              : 'border-[#243142] hover:border-[#334155] focus:border-[#10B981] focus:ring-4 focus:ring-[#10B981]/15'
          }`}
        >
          <svg
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${
              open || value ? 'text-[#10B981]' : 'text-[#64748B]'
            }`}
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M5.75 2a.75.75 0 01.75.75V4h7V2.75a.75.75 0 011.5 0V4h.25A2.75 2.75 0 0118 6.75v8.5A2.75 2.75 0 0115.25 18H4.75A2.75 2.75 0 012 15.25v-8.5A2.75 2.75 0 014.75 4H5V2.75A.75.75 0 015.75 2zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75z"
              clipRule="evenodd"
            />
          </svg>
          <span className={`truncate ${display ? 'font-medium text-[#F8FAFC]' : 'text-[#64748B]'}`}>
            {display || placeholder}
          </span>
        </button>

        {value ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onChange(''); }}
            aria-label={`Clear ${label}`}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#94A3B8] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        ) : (
          <svg
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B] transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          >
            <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
          </svg>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            key="calendar-popover"
            role="dialog"
            aria-label={`${label} calendar`}
            variants={scalePopover}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ transformOrigin: align === 'right' ? 'top right' : 'top left' }}
            className={`absolute top-full z-40 mt-2 w-72 rounded-2xl border border-[#1F2A38] bg-[#131A24] p-3.5 shadow-2xl shadow-black/50 ${
              align === 'right' ? 'right-0 sm:left-0 sm:right-auto' : 'left-0'
            }`}
          >
          {/* Calendar Header */}
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="grid h-8 w-8 place-items-center rounded-lg border border-[#243142] bg-[#18212E] text-[#CBD5E1] transition hover:bg-[#1F2A38] hover:text-[#F8FAFC]"
            >
              ‹
            </button>
            <span className="text-sm font-semibold text-[#F8FAFC]">{monthTitle}</span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="grid h-8 w-8 place-items-center rounded-lg border border-[#243142] bg-[#18212E] text-[#CBD5E1] transition hover:bg-[#1F2A38] hover:text-[#F8FAFC]"
            >
              ›
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">{w}</div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, idx) => {
              if (!day) return <div key={`b-${idx}`} className="h-8" />;
              const iso = toIso(viewYear, viewMonth, day);
              const selected = iso === value;
              const isToday = iso === todayIso;
              const disabled = isDisabled(iso);
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(iso)}
                  className={`grid h-8 w-full place-items-center rounded-lg text-xs font-medium transition ${
                    selected
                      ? 'bg-[#10B981] font-semibold text-[#052E16] shadow-sm'
                      : disabled
                      ? 'cursor-not-allowed text-[#334155]'
                      : isToday
                      ? 'bg-[#0E2E24] font-semibold text-[#10B981] ring-1 ring-inset ring-[#124E3B] hover:bg-[#124E3B]'
                      : 'text-[#CBD5E1] hover:bg-[#18212E] hover:text-[#F8FAFC]'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer */}
          <div className="mt-3 flex items-center justify-between border-t border-[#1F2A38] pt-2.5">
            <button
              type="button"
              disabled={isDisabled(todayIso)}
              onClick={() => pick(todayIso)}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#10B981] transition hover:bg-[#0E2E24] disabled:opacity-40"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => { onChange(''); setOpen(false); }}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#94A3B8] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
            >
              Clear
            </button>
          </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
