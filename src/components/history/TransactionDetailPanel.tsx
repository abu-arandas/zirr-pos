import { motion } from 'motion/react';
import { Check, X, ShoppingBag, Printer, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SaleTransaction, StoreSettings, ReceiptLayout } from '../../types';
import { safeImageUrl } from '../../lib/imageUrl';

import { useMoney } from '../../lib/useMoney';
import { showDate, showDateTime } from '../../lib/formatDate';
import { receiptFooter } from '../../lib/printing/receiptFormat';
import { saleLabel } from '../../lib/saleLabel';
import { PrintFailedNote } from '../PrintFailedNote';
export interface TransactionDetailPanelProps {
  transaction: SaleTransaction;
  settings: StoreSettings;
  receiptLayout: ReceiptLayout;
  onClose: () => void;
  onPrint: (tx: SaleTransaction) => void;
  onRefund: (tx: SaleTransaction) => void;
  /** Why this receipt did not print, while nobody has dealt with it. */
  printFailure: string | null;
  onDismissFailure: () => void;
}

/**
 * Slide-in audit view of one sale: an on-screen mock of the printed receipt,
 * plus reprint and refund. It is a preview, not the print path — what actually
 * reaches a printer is built in lib/printing.
 */
export function TransactionDetailPanel({
  transaction,
  settings,
  receiptLayout,
  onClose,
  onPrint,
  onRefund,
  printFailure,
  onDismissFailure,
}: TransactionDetailPanelProps) {
  const { amount: fmtAmount } = useMoney();

  const { t } = useTranslation();
  const isRefunded = transaction.status === 'refunded';
  const isPartial = transaction.status === 'partial';
  const logoUrl = safeImageUrl(settings.storeLogo);

  return (
    <motion.div
      initial={{ opacity: 0, x: '100%' }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: '100%' }}
      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
      id="receipt-view-section"
      className="absolute inset-y-6 inset-e-6 w-96 bg-card border border-border rounded-window shadow-xl flex flex-col overflow-hidden z-30"
    >
      <div className="p-4 flex items-center justify-between border-b border-border bg-card">
        <div className="flex items-center space-x-2">
          <Check
            size={16}
            className={isRefunded ? 'text-bad' : isPartial ? 'text-warn' : 'text-good'}
          />
          <span className="font-semibold text-sm text-foreground">
            {isRefunded
              ? t('history.transactionRefunded')
              : isPartial
                ? t('history.transactionPartial')
                : t('history.transactionPaid')}
          </span>
        </div>
        <button
          onClick={onClose}
          aria-label={t('history.closeDetails')}
          className="icon-btn hover:text-foreground hover:bg-secondary"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 p-5 overflow-y-auto bg-muted/20 flex flex-col justify-between scrollbar-none relative">
        <div
          id="audit-receipt-mockup"
          className="bg-card text-foreground border border-border rounded-card p-5 shadow-2xs text-xs relative z-10"
        >
          <div className="text-center border-b border-dashed border-border pb-4 mb-4">
            <div className="flex justify-center mb-2">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={t('history.storeLogo')}
                  className="h-8 w-auto object-contain"
                />
              ) : (
                <ShoppingBag size={24} className="text-muted-foreground" />
              )}
            </div>
            <h4 className="section-title">{settings.storeName}</h4>
            <p className="text-xs text-muted-foreground mt-0.5">{settings.storeAddress}</p>
            <p className="text-xs text-muted-foreground">{settings.storePhone}</p>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-border pb-4 mb-4">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('history.date')}</span>
              <span>{showDateTime(transaction.date)}</span>
            </div>
            {isRefunded && transaction.refundDate && (
              <div className="flex justify-between text-bad font-semibold">
                <span>{t('history.refunded').toUpperCase()}:</span>
                <span>{showDate(transaction.refundDate)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('history.receipt')}</span>
              <span dir="ltr" className="num font-semibold">
                {saleLabel(transaction)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="shrink-0 text-muted-foreground">{t('history.code')}</span>
              <span dir="ltr" className="min-w-0 break-all text-end text-muted-foreground">
                {transaction.id}
              </span>
            </div>
            {transaction.operatorName && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('history.operator')}</span>
                <span>{transaction.operatorName}</span>
              </div>
            )}
            {transaction.customerName && (
              <div className="flex justify-between font-semibold bg-secondary px-2 py-0.5 rounded-control">
                <span>{t('history.member')}</span>
                <span>{transaction.customerName}</span>
              </div>
            )}
          </div>

          <div className="space-y-2 border-b border-dashed border-border pb-4 mb-4">
            <div className="grid grid-cols-[1fr_2rem_5.5rem] text-muted-foreground font-semibold mb-1 text-xs">
              <span>{t('history.colItem')}</span>
              <span className="text-center">{t('history.colQty')}</span>
              <span className="text-end whitespace-nowrap">{t('history.colTotal')}</span>
            </div>
            {transaction.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_2rem_5.5rem]">
                <span className="truncate pe-2">
                  {item.variantName
                    ? `${item.productName} — ${item.variantName}`
                    : item.productName}
                </span>
                <span className="text-center">{item.quantity}</span>
                <span className="text-end whitespace-nowrap">
                  {settings.currency}
                  {fmtAmount(item.total)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 border-b border-dashed border-border pb-4 mb-4">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('history.subtotal')}</span>
              <span>
                {settings.currency}
                {fmtAmount(transaction.subtotal)}
              </span>
            </div>
            {transaction.discount > 0 && (
              <div className="flex justify-between text-bad">
                <span>{t('history.discount')}</span>
                <span className="num">
                  -{settings.currency}
                  {fmtAmount(transaction.discount)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-muted-foreground">
              <span>{t('history.tax')}</span>
              <span>
                {settings.currency}
                {fmtAmount(transaction.tax)}
              </span>
            </div>
            <div className="flex justify-between text-foreground font-semibold pt-2 border-t border-border text-xs mt-1">
              <span>{t('history.totalPaid')}</span>
              <span>
                {settings.currency}
                {fmtAmount(transaction.total)}
              </span>
            </div>
          </div>

          <div className="space-y-1 text-center text-xs text-muted-foreground">
            <p>
              {t('history.paidVia', {
                method: t(`history.method_${transaction.paymentMethod}`),
              })}
            </p>
            <p className="mt-1 font-semibold">{receiptFooter(receiptLayout.footer)}</p>
          </div>
        </div>
      </div>

      {printFailure && (
        <PrintFailedNote
          message={printFailure}
          onPrintAgain={() => onPrint(transaction)}
          onDismiss={onDismissFailure}
          className="mx-4 my-3"
        />
      )}

      <div className="p-4 bg-card border-t border-border flex gap-2">
        <button onClick={() => onPrint(transaction)} className="btn-secondary flex-1">
          <Printer size={14} /> {t('history.print')}
        </button>
        {!isRefunded && (
          <button onClick={() => onRefund(transaction)} className="btn-destructive flex-1">
            <RotateCcw size={14} /> {t('history.refund')}
          </button>
        )}
      </div>
    </motion.div>
  );
}
