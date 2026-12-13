import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { drawerPanelVariants, modalBackdropVariants, tactileProps } from '../lib/motion';

interface HamburgerButtonProps {
  open: boolean;
  controls: string;
  onClick: () => void;
  className?: string;
}

export function HamburgerButton({ open, controls, onClick, className = '' }: HamburgerButtonProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label="Open menu"
      aria-expanded={open}
      aria-controls={controls}
      {...tactileProps()}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#F8FAFC] transition-colors hover:bg-[#1F2A38] ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6.75h16M4 12h16M4 17.25h16" />
      </svg>
    </motion.button>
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
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="drawer-backdrop"
            variants={modalBackdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.aside
            key="drawer-panel"
            id={id}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            variants={drawerPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col border-l border-[#1F2A38] bg-[#131A24] text-[#F8FAFC] shadow-2xl shadow-black/60"
          >
            <div className="flex items-center justify-between border-b border-[#1F2A38] px-5 py-3.5">
              <div className="min-w-0">{header}</div>
              <motion.button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                {...tactileProps()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#94A3B8] transition-colors hover:bg-[#1F2A38] hover:text-[#F8FAFC]"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </motion.button>
            </div>

            <div className="flex flex-1 flex-col overflow-y-auto px-4 py-4">
              <div>{children}</div>
              {footer && (
                <div className="mt-auto pt-6">
                  <div className="border-t border-[#1F2A38] pt-4">{footer}</div>
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
