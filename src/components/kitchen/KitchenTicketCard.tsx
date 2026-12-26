import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Flame, ShoppingBag, Truck, Utensils } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { KitchenTicket, KitchenTicketItem } from '../../types';

/** Minutes after which a ticket asks for attention, and after which it is late. */
const WAITING_MINUTES = 5;
const LATE_MINUTES = 10;

/** The colours of a whole ticket. A finished one is out of the race, however long it took. */
const LOOKS = {
  fresh: { card: 'border-border bg-card', head: 'bg-secondary text-foreground' },
  waiting: { card: 'border-warn bg-warn/10', head: 'bg-warn text-warn-foreground' },
  late: { card: 'border-bad bg-bad/10', head: 'bg-bad text-bad-foreground' },
  ready: { card: 'border-good bg-good/10', head: 'bg-good text-good-foreground' },
};

function lookOf(status: KitchenTicket['status'], minutes: number): keyof typeof LOOKS {
  if (status === 'ready') return 'ready';
  if (minutes >= LATE_MINUTES) return 'late';
  return minutes >= WAITING_MINUTES ? 'waiting' : 'fresh';
}

/** Whole seconds since the ticket came in, counted up once a second. */
function useElapsedSeconds(createdAt: string): number {
  const read = () => Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000));
  const [seconds, setSeconds] = useState(read);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setSeconds(Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [createdAt]);
  return seconds;
}

function OrderType({ ticket }: { ticket: KitchenTicket }) {
  const { t } = useTranslation();
  const [Icon, label] = {
    dine_in: [
      Utensils,
      ticket.tableNumber ? t('kds.table', { number: ticket.tableNumber }) : t('kds.dineIn'),
    ] as const,
    takeaway: [ShoppingBag, t('kds.takeaway')] as const,
    delivery: [Truck, t('kds.delivery')] as const,
  }[ticket.orderType];
  return (
    <span className="flex items-center gap-1.5 text-sm font-medium">
      <Icon size={14} aria-hidden="true" /> {label}
    </span>
  );
}

function Dish({ item, onToggle }: { item: KitchenTicketItem; onToggle: () => void }) {
  return (
    <div
      role="checkbox"
      aria-checked={!!item.completed}
      aria-label={`${item.quantity} × ${item.productName}`}
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onToggle();
      }}
      className="min-h-touch flex items-start gap-3 p-2 rounded-control cursor-pointer select-none hover:bg-foreground/5"
    >
      <span className="num min-w-8 text-2xl font-semibold leading-snug">{item.quantity}</span>
      <div className="min-w-0 flex-1">
        <p
          className={`text-2xl font-semibold leading-snug wrap-break-word ${
            item.completed ? 'line-through decoration-2' : ''
          }`}
        >
          {item.productName}
        </p>
        {item.variantName && <p className="text-lg font-medium">{item.variantName}</p>}
        {item.modifiers && item.modifiers.length > 0 && (
          <p className="text-lg font-medium">
            {item.modifiers.map((modifier) => `+ ${modifier.optionName}`).join(', ')}
          </p>
        )}
        {item.notes && <p className="text-lg font-medium italic">“{item.notes}”</p>}
      </div>
      <span
        aria-hidden="true"
        className={`mt-1 size-7 shrink-0 rounded-control border-2 flex items-center justify-center ${
          item.completed
            ? 'bg-primary border-primary text-primary-foreground'
            : 'border-muted-foreground/50 bg-card'
        }`}
      >
        {item.completed && <Check size={18} className="stroke-3" />}
      </span>
    </div>
  );
}

interface KitchenTicketCardProps {
  ticket: KitchenTicket;
  /** On to the next step: cooking, ready, gone. */
  onBump: () => void;
  onToggleItem: (itemId: string) => void;
}

/**
 * One order on the kitchen screen. The dishes are written to be read from across the room, and the whole ticket
 * takes on its colour as it waits, so that the late ones are seen without reading any clock.
 */
export function KitchenTicketCard({ ticket, onBump, onToggleItem }: KitchenTicketCardProps) {
  const { t } = useTranslation();
  const seconds = useElapsedSeconds(ticket.createdAt);
  const age = lookOf(ticket.status, Math.floor(seconds / 60));
  const look = LOOKS[age];
  const clock = [Math.floor(seconds / 60), seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.95, y: 15 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
      data-age={age}
      className={`kitchen-ticket rounded-card border-2 flex flex-col shadow-xs overflow-hidden ${look.card}`}
    >
      <div className={`px-3.5 py-2.5 ${look.head}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xl font-semibold">{ticket.orderNumber}</span>
          <span className="num flex shrink-0 items-center gap-1.5 text-xl font-semibold">
            <Clock size={18} aria-hidden="true" />
            {clock}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
          <OrderType ticket={ticket} />
          {ticket.customerName && (
            <span className="truncate">{t('kds.guest', { name: ticket.customerName })}</span>
          )}
          {ticket.serverName && (
            <span className="truncate">{t('kds.server', { name: ticket.serverName })}</span>
          )}
        </div>
      </div>

      <div className="p-1.5 flex-1 space-y-0.5">
        {ticket.items.map((item) => (
          <Dish key={item.id} item={item} onToggle={() => onToggleItem(item.id)} />
        ))}
        {ticket.notes && (
          <p className="p-2 text-lg font-medium">
            <span className="font-semibold">{t('kds.note')}</span> {ticket.notes}
          </p>
        )}
      </div>

      <div className="p-3 pt-1.5">
        <button
          onClick={onBump}
          className={`btn-main w-full flex items-center justify-center transition-transform active:scale-[0.98] ${
            ticket.status === 'ready' ? 'bg-good text-good-foreground' : 'btn-primary'
          }`}
        >
          {ticket.status === 'pending' && (
            <>
              <Flame size={18} /> {t('kds.startCooking')}
            </>
          )}
          {ticket.status === 'preparing' && (
            <>
              <CheckCircle2 size={18} /> {t('kds.markReady')}
            </>
          )}
          {ticket.status === 'ready' && (
            <>
              <Check size={18} className="stroke-3" /> {t('kds.bumpComplete')}
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}
