import { useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { renderTurnstile } from '../../lib/turnstile';

/**
 * Cloudflare Turnstile's box (src/lib/turnstile.ts). Change [round] after spending a token: the box draws again for
 * a fresh one. Render it only where `turnstileOn` is true.
 */
export function TurnstileBox({
  t,
  action,
  round,
  onToken,
}: {
  t: TFunction;
  action: string;
  round: number;
  onToken(token: string | null): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // The latest callback, so a parent re-render does not redraw the box.
  const latest = useRef(onToken);
  useEffect(() => {
    latest.current = onToken;
  });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    latest.current(null);
    return renderTurnstile(
      el,
      action,
      (token) => latest.current(token),
      () => setFailed(true),
    );
  }, [action, round]);

  if (failed) {
    return <p className="text-[11px] text-destructive">{t('settings.humanCheckNotLoaded')}</p>;
  }
  return <div ref={host} className="min-h-[65px]" />;
}
