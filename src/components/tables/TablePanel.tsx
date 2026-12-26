import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { Clock, CreditCard, Plus, Receipt, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { StoreSettings, Tab } from '../../types';
import { tabItems, tabTotals } from '../../lib/tabs';
import { useMoney } from '../../lib/useMoney';
import { TABLE_LOOKS, type TableWithBill } from './tableState';

interface TablePanelProps extends TableWithBill {
  section: string;
  settings: StoreSettings;
  onClose: () => void;
  /** Seats the guests and takes their first order. */
  onSeatAndOrder: () => void;
  onOrder: () => void;
  onRequestBill: () => void;
  onPay: (bill: Tab) => void;
  onReserve: () => void;
  onSeat: () => void;
  onFree: () => void;
}

/** One table beside the floor: its bill as it stands, and what can be done next. */
export function TablePanel({
  table,
  bill,
  total,
  minutes,
  section,
  settings,
  onClose,
  onSeatAndOrder,
  onOrder,
  onRequestBill,
  onPay,
  onReserve,
  onSeat,
  onFree,
}: TablePanelProps) {
  const { t } = useTranslation();
  const { money } = useMoney();
  const isTaken = table.status === 'occupied' || table.status === 'bill_requested';
  const totals = bill && tabTotals(bill, settings);

  const main = (label: ReactNode, onClick: () => void) => (
    <button onClick={onClick} className="table-main-action btn-primary btn-main w-full">
      {label}
    </button>
  );
  const second = (label: ReactNode, onClick: () => void) => (
    <button onClick={onClick} className="btn-secondary flex-1 px-2">
      {label}
    </button>
  );
  const pay = bill && (
    <>
      <CreditCard size={18} /> {t('tables.pay')} <span className="num">{money(total)}</span>
    </>
  );
  const addItems = (
    <>
      <Plus size={18} /> {t('tables.addItems')}
    </>
  );

  return (
    <motion.aside
      id="table-panel"
      key={table.id}
      aria-label={table.name}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      className="app-panel w-72 xl:w-[22.5rem] shrink-0 flex flex-col border-s border-border bg-card max-md:fixed max-md:inset-0 max-md:z-40 max-md:w-auto"
    >
      <div className="shrink-0 flex items-start justify-between gap-2 p-4 pe-2 border-b border-border">
        <div className="min-w-0 space-y-1.5">
          <h2 className="page-title truncate">{table.name}</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className={`badge ${TABLE_LOOKS[table.status].badge}`}>
              {t(`tables.status_${table.status}`)}
            </span>
            <span>{section}</span>
            <span className="flex items-center gap-1">
              <Users size={12} aria-hidden="true" /> {t('tables.seats', { count: table.seats })}
            </span>
            {minutes !== null && (
              <span className="flex items-center gap-1">
                <Clock size={12} aria-hidden="true" /> {t('tables.minutes', { count: minutes })}
              </span>
            )}
          </div>
        </div>
        <button onClick={onClose} aria-label={t('common.close')} className="icon-btn shrink-0">
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {bill && totals ? (
          <ul className="space-y-2.5">
            {tabItems(bill).map((line, index) => (
              <li
                key={`${line.productId}-${line.variantId ?? ''}-${index}`}
                className="flex items-start gap-2 text-sm"
              >
                <span className="num shrink-0 font-semibold">{line.quantity}×</span>
                <span className="min-w-0 flex-1">
                  {line.variantName
                    ? `${line.productName} — ${line.variantName}`
                    : line.productName}
                  {line.modifiers && line.modifiers.length > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {line.modifiers.map((modifier) => modifier.optionName).join(', ')}
                    </span>
                  )}
                </span>
                <span className="num shrink-0">{money(line.price * line.quantity)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <Receipt size={24} aria-hidden="true" />
            <p className="text-sm max-w-52">
              {isTaken ? t('tables.nothingOrdered') : t('tables.nobodySeated')}
            </p>
          </div>
        )}
      </div>

      {totals && (
        <dl className="shrink-0 px-4 py-3 border-t border-border grid grid-cols-[1fr_auto] gap-y-1 [&_dd]:text-end text-sm text-muted-foreground">
          {totals.taxAmount > 0 && (
            <>
              <dt>{t('register.subtotal')}</dt>
              <dd className="num">{money(totals.subtotal)}</dd>
              <dt>
                {t('register.tax')} ({settings.taxRate}%)
              </dt>
              <dd className="num">{money(totals.taxAmount)}</dd>
            </>
          )}
          <dt className="text-base font-semibold text-foreground">{t('register.total')}</dt>
          <dd id="table-total" className="num text-xl font-semibold text-foreground">
            {money(totals.totalAmount)}
          </dd>
        </dl>
      )}

      <div className="shrink-0 p-3 space-y-2 border-t border-border">
        {table.status === 'available' && (
          <>
            <div className="flex gap-2">{second(t('tables.reserve'), onReserve)}</div>
            {main(t('tables.seatAndOrder'), onSeatAndOrder)}
          </>
        )}
        {table.status === 'reserved' && (
          <>
            <div className="flex gap-2">{second(t('tables.cancelReservation'), onFree)}</div>
            {main(t('tables.seatReservation'), onSeat)}
          </>
        )}
        {/* A table that still owes something cannot be freed: the next guests would be handed its bill. */}
        {isTaken && !bill && (
          <>
            <div className="flex gap-2">{second(t('tables.clear'), onFree)}</div>
            {main(addItems, onOrder)}
          </>
        )}
        {table.status === 'occupied' && bill && (
          <>
            <div className="flex gap-2">
              {second(t('tables.requestBill'), onRequestBill)}
              {second(t('tables.pay'), () => onPay(bill))}
            </div>
            {main(addItems, onOrder)}
          </>
        )}
        {table.status === 'bill_requested' && bill && (
          <>
            <div className="flex gap-2">{second(t('tables.addItems'), onOrder)}</div>
            {main(pay, () => onPay(bill))}
          </>
        )}
      </div>
    </motion.aside>
  );
}
