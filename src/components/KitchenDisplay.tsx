import { useEffect, useMemo, useRef, useState } from 'react';
import { Utensils, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useKdsStore } from '../stores/kdsStore';
import { useSettingsStore } from '../stores/settingsStore';
import { playKitchenBell } from '../lib/audioFeedback';
import { notify } from '../lib/utils/ui';
import { KitchenTicketCard } from './kitchen/KitchenTicketCard';
import { EmptyState } from './shared/EmptyState';

/**
 * The kitchen display board: live tickets grouped by station, oldest first.
 *
 * Ticket state lives in the KDS store rather than here, so a reload mid-service
 * or a second screen showing the same station both recover the real queue
 * instead of an empty board.
 */
export function KitchenDisplay() {
  const { t } = useTranslation();
  const tickets = useKdsStore((s) => s.tickets);
  const recentlyBumped = useKdsStore((s) => s.recentlyBumped);
  const activeStationFilter = useKdsStore((s) => s.activeStationFilter);
  const autoSound = useKdsStore((s) => s.autoSound);
  const bumpTicket = useKdsStore((s) => s.bumpTicket);
  const recallTicket = useKdsStore((s) => s.recallTicket);
  const toggleItemComplete = useKdsStore((s) => s.toggleItemComplete);
  const setActiveStationFilter = useKdsStore((s) => s.setActiveStationFilter);
  const toggleAutoSound = useKdsStore((s) => s.toggleAutoSound);

  const kitchenStations = useSettingsStore((s) => s.kitchenStations);

  // Status filtering
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'preparing' | 'ready'>(
    'all',
  );

  // The service chime belongs here, not in the store. addTicket() runs inside
  // commitSale — that is the CASHIER's tab, so ringing it there meant the
  // kitchen display, which is the screen the sound is for, stayed silent.
  // Keyed on the newest ticket id so a re-render never re-rings it.
  const newestTicketId = tickets[0]?.id ?? null;
  const lastRungRef = useRef<string | null>(newestTicketId);
  useEffect(() => {
    if (!newestTicketId || newestTicketId === lastRungRef.current) return;
    lastRungRef.current = newestTicketId;
    if (autoSound) playKitchenBell();
  }, [newestTicketId, autoSound]);

  const filteredTickets = useMemo(() => {
    const shown = tickets.filter((ticket) => {
      if (statusFilter !== 'all' && ticket.status !== statusFilter) return false;
      if (activeStationFilter !== 'all') {
        const hasStationItem = ticket.items.some(
          (item) =>
            item.stationName?.toLowerCase() === activeStationFilter.toLowerCase() ||
            item.stationId === activeStationFilter,
        );
        if (!hasStationItem) return false;
      }
      return true;
    });
    // The store keeps the newest first; the kitchen cooks the oldest first.
    return shown.reverse().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [tickets, statusFilter, activeStationFilter]);

  const stats = useMemo(() => {
    const pending = tickets.filter((t) => t.status === 'pending').length;
    const preparing = tickets.filter((t) => t.status === 'preparing').length;
    const ready = tickets.filter((t) => t.status === 'ready').length;
    return { pending, preparing, ready, total: tickets.length };
  }, [tickets]);

  const handleRecall = () => {
    const restored = recallTicket();
    if (restored) {
      notify(t('kds.ticketRecalled', { orderNumber: restored.orderNumber }));
    }
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full bg-background text-foreground overflow-hidden">
      {/* KDS Header */}
      <header className="px-6 py-3.5 border-b border-border bg-card/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="page-title">{t('kds.title')}</h1>
              <span className="badge">{t('kds.activeCount', { count: stats.total })}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t('kds.subtitle')}</p>
          </div>
        </div>

        {/* Status Pill Filters */}
        <div className="flex items-center gap-1.5 bg-secondary/70 p-1 rounded-card border border-border">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-control text-xs font-medium transition-colors ${
              statusFilter === 'all' ? 'chosen' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t('kds.all')} ({stats.total})
          </button>
          <button
            onClick={() => setStatusFilter('pending')}
            className={`px-3 py-1.5 rounded-control text-xs font-medium transition-colors flex items-center gap-1.5 ${
              statusFilter === 'pending' ? 'chosen' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="dot text-muted-foreground" />
            {t('kds.new')} ({stats.pending})
          </button>
          <button
            onClick={() => setStatusFilter('preparing')}
            className={`px-3 py-1.5 rounded-control text-xs font-medium transition-colors flex items-center gap-1.5 ${
              statusFilter === 'preparing'
                ? 'chosen'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="dot text-primary" />
            {t('kds.cooking')} ({stats.preparing})
          </button>
          <button
            onClick={() => setStatusFilter('ready')}
            className={`px-3 py-1.5 rounded-control text-xs font-medium transition-colors flex items-center gap-1.5 ${
              statusFilter === 'ready' ? 'chosen' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="dot text-good" />
            {t('kds.ready')} ({stats.ready})
          </button>
        </div>

        {/* Action controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={toggleAutoSound}
            title={autoSound ? t('kds.soundOn') : t('kds.soundOff')}
            className={`size-touch rounded-control border flex items-center justify-center transition-colors ${
              autoSound
                ? 'chosen'
                : 'bg-card border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            {autoSound ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          <button
            onClick={handleRecall}
            disabled={recentlyBumped.length === 0}
            className={`px-3 h-touch rounded-control border flex items-center gap-2 text-xs font-medium transition-colors ${
              recentlyBumped.length > 0
                ? 'bg-card border-border text-foreground hover:border-foreground/30 shadow-xs cursor-pointer'
                : 'opacity-40 border-border/60 text-muted-foreground cursor-not-allowed'
            }`}
          >
            <RotateCcw size={13} />
            <span>{t('kds.recall')}</span>
            {recentlyBumped.length > 0 && (
              <span className="text-xs">({recentlyBumped.length})</span>
            )}
          </button>
        </div>
      </header>

      {/* Stations bar (if stations are configured) */}
      {kitchenStations.length > 0 && (
        <div className="px-6 py-2 border-b border-border/60 bg-muted/20 flex items-center gap-2 overflow-x-auto">
          <span className="label me-1">{t('kds.station')}:</span>
          <button
            onClick={() => setActiveStationFilter('all')}
            className={`px-2.5 py-1 rounded-control text-xs font-medium transition-colors ${
              activeStationFilter === 'all'
                ? 'chosen'
                : 'bg-card border border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            {t('kds.allStations')}
          </button>
          {kitchenStations.map((station) => (
            <button
              key={station.id}
              onClick={() => setActiveStationFilter(station.name)}
              className={`px-2.5 py-1 rounded-control text-xs font-medium transition-colors ${
                activeStationFilter === station.name
                  ? 'chosen'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {station.name}
            </button>
          ))}
        </div>
      )}

      {/* Main tickets grid */}
      <div className="flex-1 overflow-y-auto p-4 bg-muted/10">
        {filteredTickets.length === 0 ? (
          <EmptyState
            icon={Utensils}
            text={t(tickets.length === 0 ? 'kds.noTickets' : 'kds.noTicketMatches')}
            action={
              tickets.length === 0
                ? undefined
                : {
                    label: t('kds.showAll'),
                    onClick: () => {
                      setStatusFilter('all');
                      setActiveStationFilter('all');
                    },
                  }
            }
            className="h-full"
          />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-4 auto-rows-max">
            <AnimatePresence>
              {filteredTickets.map((ticket) => (
                <KitchenTicketCard
                  key={ticket.id}
                  ticket={ticket}
                  onBump={() => bumpTicket(ticket.id)}
                  onToggleItem={(itemId) => toggleItemComplete(ticket.id, itemId)}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
