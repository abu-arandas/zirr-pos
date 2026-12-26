import { Printer, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface PrintFailedNoteProps {
  message: string;
  onPrintAgain: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * Says that something did not print, with the way to fix it inside. It takes room of its own, next to what it
 * is about, so it never lies over a button the way a passing message would.
 */
export function PrintFailedNote({
  message,
  onPrintAgain,
  onDismiss,
  className = '',
}: PrintFailedNoteProps) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className={`print-failed-note shrink-0 rounded-xl border border-bad/40 bg-card p-2 ps-3 ${className}`}
    >
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 pt-2 text-sm font-medium text-bad">{message}</p>
        <button onClick={onDismiss} aria-label={t('common.dismiss')} className="icon-btn shrink-0">
          <X size={16} />
        </button>
      </div>
      <button onClick={onPrintAgain} className="btn-secondary mt-1 w-full gap-1.5 text-sm">
        <Printer size={16} />
        {t('print.again')}
      </button>
    </div>
  );
}
