import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption {
  value: string;
  label: string;
  dotClass?: string;
}

interface Props {
  label?: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  variant?: 'field' | 'pill';
  pillClassName?: string;
  ariaLabel?: string;
  onChange: (value: string) => void;
}

export default function CustomSelect({
  label,
  value,
  options,
  placeholder = 'Select…',
  disabled = false,
  variant = 'field',
  pillClassName = '',
  ariaLabel,
  onChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; openUp: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 230 && rect.top > 230;
    const width = Math.max(rect.width, variant === 'pill' ? 168 : rect.width);
    const left = Math.min(rect.left, window.innerWidth - width - 12);
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(12, left),
      width,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    function onDoc(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onScrollOrResize() {
      updatePosition();
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, variant]);

  const toggle = () => {
    if (disabled) return;
    setOpen((v) => !v);
  };

  const menu = open && coords
    ? createPortal(
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel || label}
          style={{
            position: 'fixed',
            top: coords.openUp ? undefined : coords.top,
            bottom: coords.openUp ? window.innerHeight - coords.top : undefined,
            left: coords.left,
            width: coords.width,
            zIndex: 60,
          }}
          className="max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-200/80"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition ${
                  active
                    ? 'bg-indigo-50 font-semibold text-indigo-700'
                    : 'font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {opt.dotClass && <span className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`} />}
                  <span className="truncate">{opt.label}</span>
                </span>
                {active && (
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true">
                    <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>,
        document.body
      )
    : null;

  if (variant === 'pill') {
    return (
      <>
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={ariaLabel}
          onClick={toggle}
          className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-3 pr-2 text-xs font-medium outline-none transition focus:ring-2 focus:ring-indigo-400 disabled:opacity-50 ${pillClassName}`}
        >
          <span>{selected?.label ?? value}</span>
          <svg
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`h-3.5 w-3.5 opacity-65 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          >
            <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
          </svg>
        </button>
        {menu}
      </>
    );
  }

  return (
    <div>
      {label && (
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || label}
        onClick={toggle}
        className={`relative flex h-10 w-full items-center justify-between rounded-xl border bg-white pl-3 pr-9 text-left text-sm shadow-sm outline-none transition ${
          open
            ? 'border-indigo-500 ring-4 ring-indigo-500/10'
            : 'border-slate-200 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10'
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <span className={`flex items-center gap-2 truncate ${selected && selected.value !== '' ? 'font-medium text-slate-800' : 'text-slate-600'}`}>
          {selected?.dotClass && <span className={`h-2 w-2 shrink-0 rounded-full ${selected.dotClass}`} />}
          <span className="truncate">{selected?.label || placeholder}</span>
        </span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${
            open ? 'rotate-180 text-indigo-500' : ''
          }`}
          aria-hidden="true"
        >
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {menu}
    </div>
  );
}
