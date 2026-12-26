import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNotificationStore } from '../stores/notificationStore';

const TONES = {
  info: { icon: Info, border: 'border-border', color: 'text-muted-foreground' },
  success: { icon: CheckCircle2, border: 'border-good/50', color: 'text-good' },
  error: { icon: AlertTriangle, border: 'border-bad/50', color: 'text-bad' },
} as const;

/**
 * Renders the active toasts. Mounted once at the app root.
 */
export default function NotificationCenter() {
  const { t } = useTranslation();
  const notifications = useNotificationStore((state) => state.notifications);
  const remove = useNotificationStore((state) => state.remove);

  return (
    <div
      className="dark pointer-events-none fixed inset-x-4 top-4 z-[100] flex flex-col items-end gap-2 sm:inset-x-auto sm:end-6 sm:w-96"
      aria-live="polite"
      aria-atomic="false"
    >
      {notifications.map((notice) => {
        const { icon: Icon, border, color } = TONES[notice.tone];
        return (
          <div
            key={notice.id}
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full items-center gap-3 rounded-card border bg-card px-4 py-3 text-sm text-foreground shadow-2xl ${border}`}
          >
            <Icon size={18} className={`shrink-0 ${color}`} aria-hidden="true" />
            <p className="min-w-0 flex-1 break-words">{notice.message}</p>
            <button
              type="button"
              onClick={() => remove(notice.id)}
              aria-label={t('common.dismiss')}
              className="icon-btn -my-1.5 -me-2 hover:bg-muted hover:text-foreground"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
