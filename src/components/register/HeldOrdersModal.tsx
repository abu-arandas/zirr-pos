import type { Ref } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { WINDOW } from '../../lib/motion';
import { X, PauseCircle, Play, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { HeldOrder } from '../../types';

import { useMoney } from '../../lib/useMoney';
import { EmptyState } from '../shared/EmptyState';
interface HeldOrdersModalProps {
  open: boolean;
  /** Ref for the dialog card, from useModalA11y (focus trap / Escape / restore). */
  dialogRef: Ref<HTMLDivElement>;
  heldOrders: HeldOrder[];
  currency: string;
  onClose: () => void;
  onResume: (order: HeldOrder) => void;
  onRemove: (id: string) => void;
}

/**
 * The "hold order" list: parked carts an operator can resume or discard.
 * Extracted from Register to keep that screen focused; behavior is unchanged.
 */
export function HeldOrdersModal({
  open,
  dialogRef,
  heldOrders,
  currency,
  onClose,
  onResume,
  onRemove,
}: HeldOrdersModalProps) {
  const { amount: fmtAmount } = useMoney();

  const { t } = useTranslation();
  return (
    <AnimatePresence>
      {open && (
        <div
          id="held-orders-modal"
          className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4"
        >
          <motion.div
            {...WINDOW}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="held-orders-title"
            tabIndex={-1}
            className="modal-card max-w-md w-full overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="p-4 flex justify-between items-center border-b border-border">
              <h3 id="held-orders-title" className="page-title flex items-center gap-2">
                {t('register.heldOrders')}
                <span className="badge ms-1">{heldOrders.length}</span>
              </h3>
              <button
                onClick={onClose}
                aria-label={t('register.close')}
                className="icon-btn hover:text-foreground hover:bg-muted"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-3.5 overflow-y-auto space-y-2">
              {heldOrders.length === 0 ? (
                <EmptyState
                  icon={PauseCircle}
                  text={t('register.noHeldOrders')}
                  action={{ label: t('register.backToCart'), onClick: onClose }}
                />
              ) : (
                heldOrders.map((order) => {
                  const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
                  const orderTotal = order.items.reduce((s, i) => s + i.price * i.quantity, 0);
                  return (
                    <div
                      key={order.id}
                      className="group flex items-center justify-between gap-3 rounded-card p-3 transition-colors bg-card border border-border hover:border-foreground/20"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-foreground text-xs truncate">
                          {order.label}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {itemCount} {t('register.itemsLower')} <span className="mx-1">•</span>
                          {currency}
                          {fmtAmount(orderTotal)}
                          {order.operatorName && (
                            <>
                              <span className="mx-1">•</span>
                              {order.operatorName}
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button onClick={() => onResume(order)} className="btn-primary px-2.5">
                          <Play size={11} className="fill-current" /> {t('register.resume')}
                        </button>
                        <button
                          onClick={() => onRemove(order.id)}
                          aria-label={t('register.deleteHeld')}
                          className="icon-btn hover:text-bad hover:bg-muted"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
