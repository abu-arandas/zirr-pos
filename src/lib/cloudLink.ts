import { useCloudHealthStore } from '../stores/cloudHealthStore';
import { useSettingsStore } from '../stores/settingsStore';
import { keptDeviceLogin } from './deviceLogin';
import { deviceLoginMissing } from './supabase';
import { sendWaitingNow, testCloudConnection } from './sync';

/**
 * Brings a linked terminal back to its cloud by itself: after a restart, an outage, or a subscription that ran out
 * and was renewed. Pressing Test Connection used to be the only way, on a screen a cashier cannot open.
 *
 * Only a terminal that has been linked before. The first link uploads the shop and then replaces the local copy
 * with the merged one, and that stays something an admin starts.
 */

const CHECK_INTERVAL_MS = 30_000;
/** The longest wait between two tries, for a problem that somebody has to solve. */
const MAX_WAIT_MS = 5 * 60_000;

/** True when the terminal is connected again. */
async function reconnect(): Promise<boolean> {
  const { supabaseConfig, cloudAdoptedFor } = useSettingsStore.getState();
  const url = supabaseConfig.url.trim();
  if (!supabaseConfig.enabled || !supabaseConfig.anonKey || cloudAdoptedFor !== url) return false;

  if (deviceLoginMissing(supabaseConfig)) {
    const login = await keptDeviceLogin(url);
    if (!login) {
      useCloudHealthStore.getState().setProblem('signin');
      return false;
    }
    const { supabaseConfig: current, setSupabaseConfig } = useSettingsStore.getState();
    setSupabaseConfig({ ...current, authEmail: login.email, authPassword: login.password });
    // It has its login. Without a connection that is all there is to know, and nobody has to sign in for it.
    useCloudHealthStore.getState().setProblem(null);
  }

  if ((await testCloudConnection(url, supabaseConfig.anonKey)) !== 'ok') return false;

  // Read again: an admin may have changed the project, or switched sync off, while the check ran.
  const { supabaseConfig: current, setSupabaseConfig } = useSettingsStore.getState();
  if (!current.enabled || current.url.trim() !== url) return false;
  setSupabaseConfig({ ...current, status: 'connected' });
  return true;
}

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let waitMs = CHECK_INTERVAL_MS;
let nextTryAt = 0;

/** The status is remembered across restarts and the login is not, so "connected" alone proves nothing at start. */
const healthy = (): boolean => {
  const { supabaseConfig } = useSettingsStore.getState();
  return (
    supabaseConfig.status === 'connected' &&
    useCloudHealthStore.getState().problem === null &&
    !deviceLoginMissing(supabaseConfig)
  );
};

/** One look at the link. `now` skips the wait that earlier failures have built up. */
export async function checkCloudLink({ now = false }: { now?: boolean } = {}): Promise<void> {
  if (running || healthy() || (!now && Date.now() < nextTryAt)) return;
  running = true;
  try {
    if (await reconnect()) {
      waitMs = CHECK_INTERVAL_MS;
      nextTryAt = 0;
      await sendWaitingNow();
    } else {
      nextTryAt = Date.now() + waitMs;
      waitMs = Math.min(waitMs * 2, MAX_WAIT_MS);
    }
  } finally {
    running = false;
  }
}

const checkNow = (): void => void checkCloudLink({ now: true });

/** Starts looking after the link. Idempotent. */
export function startCloudLink(): void {
  if (timer !== null) return;
  timer = setInterval(() => void checkCloudLink(), CHECK_INTERVAL_MS);
  window.addEventListener('online', checkNow);
  checkNow();
}

export function stopCloudLink(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
  waitMs = CHECK_INTERVAL_MS;
  nextTryAt = 0;
  window.removeEventListener('online', checkNow);
}
