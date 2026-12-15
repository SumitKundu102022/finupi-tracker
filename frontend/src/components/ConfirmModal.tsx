import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { tactileProps } from '../lib/motion';
import AnimatedModal from './AnimatedModal';

interface Props {
  open: boolean;
  icon?: ReactNode;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  icon,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const confirmBtnCls = tone === 'warning'
    ? 'bg-[#F59E0B] text-[#052E16] hover:bg-amber-400 focus:ring-amber-500/25'
    : tone === 'primary'
    ? 'bg-[#10B981] text-[#052E16] hover:bg-[#34D399] focus:ring-[#10B981]/25'
    : 'bg-[#EF4444] text-white hover:bg-red-500 focus:ring-red-500/25';

  return (
    <AnimatePresence>
      {open && (
        <AnimatedModal
          role="alertdialog"
          ariaLabelledBy="confirm-modal-title"
          ariaDescribedBy="confirm-modal-desc"
          busy={busy}
          onClose={onCancel}
          panelClassName={`relative w-full max-w-[440px] rounded-3xl border border-[#1F2A38] bg-[#131A24] px-7 pb-7 ${icon ? 'pt-8' : 'pt-10'} text-center shadow-2xl shadow-black/60`}
        >
          <motion.button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close"
            {...tactileProps(busy)}
            className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full border border-[#243142] bg-[#18212E] text-[#94A3B8] transition-colors hover:bg-[#1F2A38] hover:text-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </motion.button>

          {icon && <div className="mb-4 flex justify-center">{icon}</div>}

          <h3 id="confirm-modal-title" className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            {title}
          </h3>
          <p id="confirm-modal-desc" className="mx-auto mt-2.5 max-w-sm whitespace-pre-line text-sm leading-relaxed text-[#94A3B8]">
            {message}
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3.5">
            <motion.button
              type="button"
              disabled={busy}
              onClick={onCancel}
              {...tactileProps(busy)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#243142] bg-[#161E29] px-4 text-sm font-semibold text-[#F8FAFC] transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cancelLabel}
            </motion.button>
            <motion.button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              {...tactileProps(busy)}
              className={`inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold outline-none transition-colors focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60 ${confirmBtnCls}`}
            >
              {busy ? 'Please wait…' : confirmLabel}
            </motion.button>
          </div>
        </AnimatedModal>
      )}
    </AnimatePresence>
  );
}
