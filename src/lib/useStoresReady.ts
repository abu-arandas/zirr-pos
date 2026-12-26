import { useEffect, useState } from 'react';

interface PersistedStore {
  persist: {
    hasHydrated: () => boolean;
    onFinishHydration: (listener: () => void) => () => void;
  };
}

/** How long a till waits for its saved data before it opens without it. */
const GIVE_UP_AFTER_MS = 3000;

/**
 * True once every given store has read what it saved on this terminal. Storage that cannot be read never
 * reports finishing, so the wait is limited: a till that cannot recall a sale must still be able to sell.
 *
 * `stores` must be the same array on every render.
 */
export function useStoresReady(stores: readonly PersistedStore[]): boolean {
  const [ready, setReady] = useState(() => stores.every((store) => store.persist.hasHydrated()));

  useEffect(() => {
    if (ready) return;
    const check = () => {
      if (stores.every((store) => store.persist.hasHydrated())) setReady(true);
    };
    const stopListening = stores.map((store) => store.persist.onFinishHydration(check));
    // The last of them may have finished between the first render and this effect, and will not say so again.
    check();
    const timer = setTimeout(() => setReady(true), GIVE_UP_AFTER_MS);
    return () => {
      clearTimeout(timer);
      stopListening.forEach((stop) => stop());
    };
  }, [ready, stores]);

  return ready;
}
