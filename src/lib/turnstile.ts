/**
 * Cloudflare Turnstile, the "are you human" box Supabase's CAPTCHA protection checks. A till's own sign-ins go
 * through the server (src/lib/supabase/client.ts, signInThroughServer) and never need it; only a person opening a
 * new shop from the web POS does (Settings, "Start my shop"), since their account has no POS yet.
 *
 * A build made with `VITE_TURNSTILE_SITE_KEY` (the widget's public site key) shows the box in a browser. The Windows
 * app never does: it runs from a file, where Turnstile cannot load.
 */
const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? '';

/** Whether this build, in this window, asks for the box. */
export const turnstileOn = siteKey !== '' && typeof window !== 'undefined' && !window.electronAPI;

interface TurnstileApi {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  remove(widgetId: string): void;
}

let loading: Promise<TurnstileApi> | null = null;

/** Loads Cloudflare's script once (explicit rendering: nothing draws until asked). */
function load(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (api) resolve(api);
      else reject(new Error('Turnstile did not start'));
    };
    script.onerror = () => {
      loading = null; // the next box tries again
      reject(new Error('Turnstile did not load'));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Draws the box into [container] for [action]; [onToken] gets each answer, and null when it expires or fails.
 * Returns a function that removes it. [onFailed] runs when the script cannot load.
 */
export function renderTurnstile(
  container: HTMLElement,
  action: string,
  onToken: (token: string | null) => void,
  onFailed: () => void,
): () => void {
  let widgetId: string | undefined;
  let gone = false;
  load().then(
    (api) => {
      if (gone) return;
      widgetId = api.render(container, {
        sitekey: siteKey,
        action,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        language: document.documentElement.lang || 'auto',
        callback: (token: string) => onToken(token),
        'expired-callback': () => onToken(null),
        'error-callback': () => onToken(null),
      });
    },
    () => {
      if (!gone) onFailed();
    },
  );
  return () => {
    gone = true;
    if (widgetId) void load().then((api) => api.remove(widgetId!));
  };
}
