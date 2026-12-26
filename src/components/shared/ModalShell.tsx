import type { ReactNode, Ref } from 'react';
import { motion } from 'motion/react';
import { WINDOW } from '../../lib/motion';

export interface ModalShellProps {
  id?: string;
  modalRef: Ref<HTMLDivElement>;
  titleId: string;
  className: string;
  children: ReactNode;
}

/**
 * Shared modal frame for the form dialogs used by Inventory and Settings.
 * Keeping the dialog semantics in one place makes future extracted forms less
 * likely to omit the focus target, accessible title relationship, or exit
 * animation while preserving each form's content-specific sizing.
 */
export function ModalShell({ id, modalRef, titleId, className, children }: ModalShellProps) {
  return (
    <div id={id} className="modal-backdrop fixed inset-0 flex items-center justify-center z-50 p-4">
      <motion.div
        {...WINDOW}
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`modal-card ${className}`}
      >
        {children}
      </motion.div>
    </div>
  );
}
