import { useHeldOrderStore } from '../stores/heldOrderStore';
import { useSaleStore } from '../stores/saleStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useShiftStore } from '../stores/shiftStore';
import { useTabStore } from '../stores/tabStore';
import { useTransactionStore } from '../stores/transactionStore';

const STORES = [
  useHeldOrderStore,
  useSaleStore,
  useSettingsStore,
  useShiftStore,
  useTabStore,
  useTransactionStore,
];

/** What the till is in the middle of right now. */
function currentActivity() {
  const [lastSale] = useTransactionStore.getState().transactions;
  const soldAt = lastSale ? Date.parse(lastSale.createdAt) : NaN;
  return {
    openWork:
      useShiftStore.getState().currentShiftId !== null ||
      useTabStore.getState().tabs.some((tab) => tab.status === 'open') ||
      useHeldOrderStore.getState().heldOrders.length > 0 ||
      (useSaleStore.getState().sale?.items.length ?? 0) > 0,
    lastSaleAt: Number.isNaN(soldAt) ? null : soldAt,
    language: useSettingsStore.getState().language,
  };
}

/**
 * Keeps the Windows app told what the till is in the middle of, so that one reopened in the middle of the
 * day opens at once instead of updating first. Returns what stops it. Does nothing in a browser.
 */
export function startTillActivity(): () => void {
  const api = window.electronAPI;
  if (!api?.reportActivity) return () => {};
  let sent = '';
  const report = () => {
    // Before a store has read what it saved, it looks as if nothing were open.
    if (!STORES.every((store) => store.persist.hasHydrated())) return;
    const activity = currentActivity();
    const key = JSON.stringify(activity);
    if (key === sent) return;
    sent = key;
    api.reportActivity?.(activity);
  };
  const stops = STORES.flatMap((store) => [
    store.subscribe(report),
    store.persist.onFinishHydration(report),
  ]);
  report();
  return () => stops.forEach((stop) => stop());
}
