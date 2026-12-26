import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, RefreshCw, Store as StoreIcon, TrendingUp, Radio } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSettingsStore } from '../stores/settingsStore';
import { fetchFleetSummary } from '../lib/fleetClient';
import { summarizeFleet, StorePresence } from '../lib/fleet';

import { useMoney } from '../lib/useMoney';
import { showDateTime } from '../lib/formatDate';
interface FleetBoardProps {
  orgId: string;
}

const PRESENCE_BADGE: Record<StorePresence, string> = {
  online: 'badge-good',
  stale: 'badge-warn',
  offline: '',
};

/**
 * Super-admin fleet board: every store in the org with live online/offline
 * state and today's totals. Read-only. Data comes from the fleet_summary RPC;
 * on any backend hiccup it renders an empty state rather than breaking.
 */
export default function FleetBoard({ orgId }: FleetBoardProps) {
  const { amount: fmtAmount, digits } = useMoney();

  const { t } = useTranslation();
  const settings = useSettingsStore((s) => s.settings);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchFleetSummary>>>([]);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      setRows(await fetchFleetSummary(orgId, start));
    } finally {
      setLoading(false);
      setLoadedOnce(true);
    }
  }, [orgId]);

  useEffect(() => {
    let cancelled = false;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    void (async () => {
      try {
        const r = await fetchFleetSummary(orgId, start);
        if (!cancelled) setRows(r);
      } catch (err) {
        console.error('Failed to load fleet summary:', err);
      } finally {
        if (!cancelled) setLoadedOnce(true);
      }
    })();
    // Re-derive presence on a timer so a store going quiet flips to offline
    // without a manual refresh.
    const tick = setInterval(() => setRows((r) => [...r]), 30_000);
    return () => {
      cancelled = true;
      clearInterval(tick);
    };
  }, [orgId]);

  const summary = useMemo(() => summarizeFleet(rows, undefined, digits), [rows, digits]);
  const cur = settings.currency;

  return (
    <div id="fleet-root" className="flex-1 flex flex-col min-h-0 overflow-hidden p-6">
      <div className="mb-5 shrink-0 flex items-center justify-between">
        <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
          <h2 className="page-title">{t('fleet.title')}</h2>
          <p className="text-muted-foreground text-xs mt-0.5">{t('fleet.subtitle')}</p>
        </motion.div>
        <button onClick={load} disabled={loading} className="btn-secondary">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          {t('fleet.refresh')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-5 pe-1 pb-6">
        {/* Fleet KPI row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card border border-border rounded-card p-5 shadow-2xs">
            <div className="flex justify-between items-start mb-2">
              <span className="label">{t('fleet.storesOnline')}</span>
              <Radio size={16} className="text-good" />
            </div>
            <p className="num font-semibold text-foreground text-2xl">
              {summary.onlineCount}
              <span className="text-muted-foreground text-base font-normal">
                {' '}
                / {summary.storeCount}
              </span>
            </p>
          </div>
          <div className="bg-card border border-border rounded-card p-5 shadow-2xs">
            <div className="flex justify-between items-start mb-2">
              <span className="label">{t('fleet.revenueToday')}</span>
              <TrendingUp size={16} className="text-good" />
            </div>
            <p className="num font-semibold text-good text-2xl">
              {cur}
              {fmtAmount(summary.totalRevenue)}
            </p>
          </div>
          <div className="bg-card border border-border rounded-card p-5 shadow-2xs">
            <div className="flex justify-between items-start mb-2">
              <span className="label">{t('fleet.ordersToday')}</span>
              <StoreIcon size={16} className="text-foreground" />
            </div>
            <p className="num font-semibold text-foreground text-2xl">{summary.totalOrders}</p>
          </div>
        </div>

        {/* Store list */}
        <div className="bg-card border border-border rounded-card shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border bg-muted/20">
            <h3 className="section-title">{t('fleet.stores')}</h3>
          </div>
          {summary.stores.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
              <Building2 size={36} className="opacity-20" />
              <p className="text-xs max-w-sm text-center px-6">
                {loadedOnce ? t('fleet.noStores') : t('fleet.loading')}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {summary.stores.map((s) => (
                <li
                  key={s.storeId}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-secondary/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-foreground block truncate">
                        {s.storeName}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {s.lastSeenAt
                          ? `${t('fleet.lastSeen')} ${showDateTime(s.lastSeenAt)}`
                          : t('fleet.neverSeen')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-5 shrink-0">
                    <div className="text-end hidden sm:block">
                      <span className="num font-semibold text-foreground text-sm block">
                        {cur}
                        {fmtAmount(s.revenue)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {s.orders} {t('fleet.ordersLabel')}
                      </span>
                    </div>
                    <span className={`badge ${PRESENCE_BADGE[s.presence]}`}>
                      <span className="dot" />
                      {t(`fleet.presence_${s.presence}`)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
