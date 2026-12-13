import { useEffect, type FormEventHandler, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';

interface Props {
  onClose?: () => void;
  dismissible?: boolean;
  busy?: boolean;
  role?: 'dialog' | 'alertdialog';
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  panelClassName?: string;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
}

export default function AnimatedModal({
  onClose,
  dismissible = true,
  busy = false,
  role = 'dialog',
  ariaLabelledBy,
  ariaDescribedBy,
  panelClassName = 'card-dark w-full max-w-md space-y-4',
  onSubmit,
  children,
}: Props) {
  useEffect(() => {
    if (!dismissible || !onClose) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose?.();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dismissible, busy, onClose]);

  return (
    <motion.div
      variants={modalBackdropVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      role={role}
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      onClick={() => { if (dismissible && !busy) onClose?.(); }}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-[2px]"
    >
      {onSubmit ? (
        <motion.form
          variants={modalPanelVariants}
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          className={panelClassName}
        >
          {children}
        </motion.form>
      ) : (
        <motion.div
          variants={modalPanelVariants}
          onClick={(e) => e.stopPropagation()}
          className={panelClassName}
        >
          {children}
        </motion.div>
      )}
    </motion.div>
  );
}
