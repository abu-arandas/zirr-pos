import type { ReactNode } from 'react';
import { Check } from 'lucide-react';

export interface ModalFooterProps {
  /** Label on the dismiss button. */
  cancelLabel: string;
  /** Label on the confirm button. */
  confirmLabel: ReactNode;
  onCancel(): void;
  onConfirm(): void;
  /** Greys out and blocks the confirm button while the form is incomplete. */
  confirmDisabled?: boolean;
}

/**
 * The cancel/confirm bar pinned to the bottom of a form dialog. Extracted so
 * the two inventory modals cannot drift apart on button order, spacing, or the
 * disabled treatment, which are the things an operator notices first.
 */
export function ModalFooter({
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  confirmDisabled = false,
}: ModalFooterProps) {
  return (
    <div className="modal-divider-top px-6 py-4 flex justify-end gap-2">
      <button onClick={onCancel} className="btn-secondary">
        {cancelLabel}
      </button>
      <button onClick={onConfirm} disabled={confirmDisabled} className="btn-primary">
        <Check size={16} /> {confirmLabel}
      </button>
    </div>
  );
}
