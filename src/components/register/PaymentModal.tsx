import type { ComponentType, Ref } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Check, Split } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DirectPaymentMethod, Payment } from '../../types';

import { moneyTolerance } from '../../lib/money';
import { useMoney } from '../../lib/useMoney';
import { CashPayment } from './CashPayment';
import { SplitPayment } from './SplitPayment';

/**
 * One selectable tender type, with the icon and active styling the payment
 * modal renders it with.
 */
export interface PaymentMethodOption {
  id: DirectPaymentMethod;
  label: string;
  icon: ComponentType<{ size?: number }>;
  activeClass: string;
}

interface PaymentModalProps {
  open: boolean;
  /** Ref for the dialog card, from useModalA11y (focus trap / Escape / restore). */
  dialogRef: Ref<HTMLDivElement>;
  totalAmount: number;
  paymentMethods: readonly PaymentMethodOption[];
  paymentMethod: DirectPaymentMethod;
  /** Pays the whole amount this way, and leaves a split if one was begun. */
  onSelectMethod: (method: DirectPaymentMethod) => void;
  splitMode: boolean;
  onSplit: () => void;
  splitPayments: Payment[];
  splitRemaining: number;
  splitPaidTotal: number;
  onAddSplit: () => void;
  onUpdateSplit: (index: number, patch: Partial<Payment>) => void;
  onRemoveSplit: (index: number) => void;
  cashPaidText: string;
  onCashPaidChange: (value: string) => void;
  onComplete: () => void;
  onClose: () => void;
}

/**
 * The checkout / payment modal: one payment or several, and order completion.
 * Register keeps ownership of the payment state and passes it down with the
 * derived totals and handlers.
 *
 * The window is the same size whichever way is chosen, so no button moves from
 * under a finger.
 */
export function PaymentModal({
  open,
  dialogRef,
  totalAmount,
  paymentMethods,
  paymentMethod,
  onSelectMethod,
  splitMode,
  onSplit,
  splitPayments,
  splitRemaining,
  splitPaidTotal,
  onAddSplit,
  onUpdateSplit,
  onRemoveSplit,
  cashPaidText,
  onCashPaidChange,
  onComplete,
  onClose,
}: PaymentModalProps) {
  const { currency, amount: fmtAmount, digits } = useMoney();
  const { t } = useTranslation();

  const isCovered = splitMode
    ? splitPaidTotal >= totalAmount - moneyTolerance(digits)
    : paymentMethod !== 'cash' || (parseFloat(cashPaidText) || 0) >= totalAmount;
  const methodClass = 'pay-method-btn justify-center text-sm';

  return (
    <AnimatePresence>
      {open && (
        <div
          id="payment-modal"
          className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4"
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-modal-title"
            tabIndex={-1}
            initial={{ scale: 0.9, opacity: 0, y: 28 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 28 }}
            transition={{ type: 'spring', stiffness: 280, damping: 22 }}
            className="modal-card max-w-3xl w-full max-h-full overflow-hidden flex flex-col"
          >
            <div className="modal-divider-bottom shrink-0 py-2 pe-2 ps-4 flex justify-between items-center gap-3">
              <h3 id="payment-modal-title" className="font-semibold text-foreground text-lg">
                {t('register.selectPaymentMethod')}
              </h3>
              <p className="ms-auto flex items-baseline gap-2 text-sm text-muted-foreground">
                {t('register.amountToPay')}
                <span id="amount-to-pay" className="num text-2xl font-bold text-foreground">
                  {currency}
                  {fmtAmount(totalAmount)}
                </span>
              </p>
              <button
                onClick={onClose}
                aria-label={t('register.close')}
                className="icon-btn hover:text-foreground hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-5 gap-2">
                {paymentMethods.map((m) => {
                  const MIcon = m.icon;
                  const isSelected = !splitMode && paymentMethod === m.id;
                  return (
                    <motion.button
                      key={m.id}
                      id={`pay-method-${m.id}`}
                      // Whichever way was used last has the focus, where a stray scan can do no harm.
                      data-autofocus={isSelected || undefined}
                      onClick={() => onSelectMethod(m.id)}
                      whileTap={{ scale: 0.96 }}
                      aria-pressed={isSelected}
                      className={`${methodClass} ${isSelected ? m.activeClass : ''}`}
                    >
                      <MIcon size={20} />
                      <span>{m.label}</span>
                    </motion.button>
                  );
                })}
                <motion.button
                  id="split-toggle-btn"
                  onClick={onSplit}
                  whileTap={{ scale: 0.96 }}
                  aria-pressed={splitMode}
                  className={`${methodClass} ${splitMode ? 'active-split' : ''}`}
                >
                  <Split size={20} />
                  <span>{t('register.splitPayment')}</span>
                </motion.button>
              </div>

              <div className="grid min-h-[21.25rem]">
                {splitMode ? (
                  <SplitPayment
                    payments={splitPayments}
                    remaining={splitRemaining}
                    onAdd={onAddSplit}
                    onUpdate={onUpdateSplit}
                    onRemove={onRemoveSplit}
                  />
                ) : paymentMethod === 'cash' ? (
                  <CashPayment
                    totalAmount={totalAmount}
                    cashText={cashPaidText}
                    onCashChange={onCashPaidChange}
                  />
                ) : (
                  // What the cashier types into the card machine or reads out to the customer.
                  <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-muted/40 p-4 text-center">
                    <span className="text-sm font-medium text-muted-foreground">
                      {t('register.amountToPay')}
                    </span>
                    <span className="num text-5xl font-bold leading-tight tracking-tight text-foreground">
                      {fmtAmount(totalAmount)}
                    </span>
                    <span className="text-sm font-medium text-muted-foreground">{currency}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="modal-divider-top shrink-0 p-4 flex items-center gap-2.5">
              <button
                onClick={onClose}
                className="btn-secondary h-14 px-4 rounded-xl text-sm font-medium gap-1.5"
              >
                {t('register.cancel')}
                <span className="kbd text-xs">Esc</span>
              </button>
              <motion.button
                id="complete-order-btn"
                whileTap={{ scale: 0.98 }}
                onClick={onComplete}
                disabled={!isCovered}
                className="btn-primary btn-main flex-1 disabled:opacity-30"
              >
                <Check size={18} strokeWidth={2.2} />
                <span>{t('register.completeOrder')}</span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
