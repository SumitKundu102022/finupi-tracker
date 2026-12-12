import { useEffect, type ReactNode } from 'react';

interface HamburgerButtonProps {
  open: boolean;
  controls: string;
  onClick: () => void;
  className?: string;
}

export function HamburgerButton({ open, controls, onClick, className = '' }: HamburgerButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open menu"
      aria-expanded={open}
      aria-controls={controls}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#F8FAFC] transition hover:bg-[#1F2A38] ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6.75h16M4 12h16M4 17.25h16" />
      </svg>
    </button>
  );
}

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  id?: string;
  ariaLabel?: string;
  expandMediaQuery?: string;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export default function MobileDrawer({
  open,
  onClose,
  id,
  ariaLabel = 'Navigation menu',
  expandMediaQuery,
  header,
  footer,
  children,
}: MobileDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !expandMediaQuery || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(expandMediaQuery);
    const onMatchChange = () => {
      if (mql.matches) onClose();
    };
    onMatchChange();

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onMatchChange);
      return () => mql.removeEventListener('change', onMatchChange);
    }
    if (typeof mql.addListener === 'function') {
      mql.addListener(onMatchChange);
      return () => mql.removeListener(onMatchChange);
    }
    return undefined;
  }, [open, expandMediaQuery, onClose]);

  return (
    <>
      <div
        className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] transition-opacity duration-200 ${
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col border-l border-[#1F2A38] bg-[#131A24] text-[#F8FAFC] shadow-2xl shadow-black/60 transition-all duration-200 ease-out ${
          open ? 'visible translate-x-0' : 'invisible translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#1F2A38] px-5 py-3.5">
          <div className="min-w-0">{header}</div>
          <button
            type="button"
            onClick={onClose}
            tabIndex={open ? undefined : -1}
            aria-label="Close navigation menu"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#94A3B8] transition hover:bg-[#1F2A38] hover:text-[#F8FAFC]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-y-auto px-4 py-4">
          <div>{children}</div>
          {footer && (
            <div className="mt-auto pt-6">
              <div className="border-t border-[#1F2A38] pt-4">{footer}</div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
