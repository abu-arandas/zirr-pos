import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import type { UpdateStatus } from '../../electron';

export interface VersionPanelProps {
  t: TFunction;
}

/** What the last look for a new version came to, in words for whoever runs the shop. */
function updateLine(t: TFunction, { outcome, waiting }: UpdateStatus): string {
  const version = waiting ?? '';
  if (waiting && outcome === 'gave-up') return t('settings.updateGaveUp', { version });
  if (waiting && outcome === 'not-proved') return t('settings.updateNotProved', { version });
  if (waiting && outcome === 'no-copy') return t('settings.updateNoCopy', { version });
  if (waiting) return t('settings.updateWaiting', { version });
  return t('settings.updateAutomatic');
}

/** Which version this till runs and, in the Windows app, whether a newer one is on its way. */
export function VersionPanel({ t }: VersionPanelProps) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);

  useEffect(() => {
    let current = true;
    void window.electronAPI?.getUpdateStatus?.().then((answer) => {
      if (current) setStatus(answer);
    });
    return () => {
      current = false;
    };
  }, []);

  return (
    <div className="bg-card border border-border rounded-card p-5 shadow-2xs max-w-4xl mx-auto">
      <h3 className="section-title">
        {t('settings.version', { version: import.meta.env.VITE_APP_VERSION })}
      </h3>
      {status && <p className="text-xs text-muted-foreground mt-1.5">{updateLine(t, status)}</p>}
    </div>
  );
}
