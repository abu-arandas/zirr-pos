import type { ComponentType, RefObject } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ShoppingBag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BarcodeSvg } from '../BarcodeSvg';
import type { PrinterConfig, ReceiptLayout, SaleTransaction, StoreSettings } from '../../types';
import { receiptFooter, resolveCustomerLayout } from '../../lib/printing/receiptFormat';
import { safeImageUrl } from '../../lib/imageUrl';

import { useMoney } from '../../lib/useMoney';
import { showDateTime } from '../../lib/formatDate';
import { paymentLabelKey } from '../../lib/paymentLabel';
/**
 * One button in the post-sale receipt modal — print, email, share — as an
 * icon, label and handler.
 */
export interface ReceiptAction {
  icon: ComponentType<{ size?: number }>;
  label: string;
  onClick: () => void;
}

interface ReceiptModalProps {
  open: boolean;
  /** Ref for the dialog card, from useModalA11y (focus trap / Escape / restore). */
  dialogRef: RefObject<HTMLDivElement | null>;
  receipt: SaleTransaction | null;
  settings: StoreSettings;
  printerConfig: PrinterConfig;
  receiptLayout: ReceiptLayout;
  showBarcode: boolean;
  actions: ReceiptAction[];
  onClose: () => void;
}

/**
 * The post-sale receipt preview: a thermal-style receipt plus the print /
 * kitchen / share / email actions. Extracted from Register; it renders the
 * passed transaction and settings and invokes the passed actions, so behavior
 * is unchanged.
 */
export function ReceiptModal({
  open,
  dialogRef,
  receipt,
  settings,
  printerConfig,
  receiptLayout,
  showBarcode,
  actions,
  onClose,
}: ReceiptModalProps) {
  const { amount: fmtAmount } = useMoney();

  const { t } = useTranslation();
  const resolvedLayout = resolveCustomerLayout(receiptLayout, printerConfig);
  const { show } = resolvedLayout;
  return (
    <AnimatePresence>
      {open && receipt && (
        <div
          id="receipt-modal"
          className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4"
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-modal-title"
            tabIndex={-1}
            initial={{ scale: 0.88, opacity: 0, y: 32 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.88, opacity: 0, y: 32 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            className="receipt-card max-w-sm w-full overflow-hidden flex flex-col rounded-3xl"
          >
            <div className="bg-card border-b border-border p-6 text-center flex flex-col items-center relative overflow-hidden">
              {/* The till's one celebration, on screen only (never printed): a coin drops into the tick, and
                  "Sold!" pops above the title. Over in about half a second, so the next sale is not kept waiting. */}
              <div className="relative size-12 mb-3">
                <motion.span
                  aria-hidden="true"
                  className="absolute start-2.5 top-2.5 size-7 rounded-full border-2 shadow-xs"
                  style={{
                    background: 'var(--brand-thread)',
                    borderColor: 'color-mix(in srgb, var(--brand-thread) 70%, black)',
                  }}
                  initial={{ y: -48, opacity: 0 }}
                  animate={{ y: [-48, 0, 0], opacity: [0, 1, 0], scale: [1, 1, 0.5] }}
                  transition={{ duration: 0.5, times: [0, 0.65, 1], ease: 'easeIn' }}
                />
                <motion.div
                  initial={{ scale: 0, rotate: -45 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 12, delay: 0.3 }}
                  className="relative size-12 rounded-full bg-foreground text-background flex items-center justify-center shadow-xs"
                >
                  <Check size={24} strokeWidth={2.5} />
                </motion.div>
              </div>
              <motion.p
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 14, delay: 0.38 }}
                className="text-sm font-semibold text-primary mb-0.5"
                aria-hidden="true"
              >
                {t('register.sold')}
              </motion.p>
              <h3
                id="receipt-modal-title"
                className="font-semibold text-foreground text-xl tracking-tight mb-1"
              >
                {t('register.paymentSuccessful')}
              </h3>
              <p className="text-muted-foreground font-mono text-xs font-medium bg-muted px-2.5 py-0.5 rounded-full border border-border">
                {t('register.receipt')} <span dir="ltr">{receipt.id.substring(0, 11)}</span>
              </p>
            </div>

            <div className="px-6 pb-6 pt-0 flex-1 overflow-y-auto max-h-105 relative -mt-4 z-20">
              <div
                id="thermal-receipt"
                className="bg-white dark:bg-slate-950 border-x border-slate-200 dark:border-slate-800 border-y-[6px] border-dashed rounded-xl p-6 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)] space-y-4 font-mono text-xs text-slate-700 dark:text-slate-300"
              >
                <div className="text-center border-b border-dashed border-slate-300 dark:border-slate-700 pb-4">
                  {show.logo && (
                    <div className="flex justify-center mb-3">
                      {safeImageUrl(settings.storeLogo) ? (
                        <img
                          src={safeImageUrl(settings.storeLogo)}
                          alt={t('receiptCfg.tg_logo')}
                          className="h-8 w-auto object-contain grayscale opacity-80 dark:invert"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <ShoppingBag size={28} className="text-slate-800 dark:text-slate-200" />
                      )}
                    </div>
                  )}
                  {show.storeName && (
                    <h4 className="font-bold text-slate-900 dark:text-white text-base uppercase tracking-widest">
                      {settings.storeName}
                    </h4>
                  )}
                  {show.address && settings.storeAddress && (
                    <p className="text-[10px] text-slate-500 mt-2">{settings.storeAddress}</p>
                  )}
                  {show.phone && settings.storePhone && (
                    <p className="text-[10px] text-slate-500">{settings.storePhone}</p>
                  )}
                </div>

                <div className="space-y-1.5 text-[10px] border-b border-dashed border-slate-300 dark:border-slate-700 pb-4">
                  {show.date && (
                    <div className="flex justify-between">
                      <span>{t('history.date')}</span>
                      <span>{showDateTime(receipt.date)}</span>
                    </div>
                  )}
                  {show.receiptNumber && (
                    <div className="flex justify-between gap-3">
                      <span>{t('register.receipt').toUpperCase()}:</span>
                      <span dir="ltr" className="min-w-0 break-all text-end">
                        {receipt.id}
                      </span>
                    </div>
                  )}
                  {show.operator && (
                    <div className="flex justify-between">
                      <span>{t('register.operator')}:</span>
                      <span>{receipt.operatorName || '—'}</span>
                    </div>
                  )}
                  {show.customer && receipt.customerName && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold mt-1">
                      <span>{t('register.member')}:</span>
                      <span>{receipt.customerName}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-b border-dashed border-slate-300 dark:border-slate-700 pb-4">
                  {receipt.items.map((item, idx) => (
                    <div key={idx}>
                      <div className="flex justify-between items-start gap-4">
                        <span className="flex-1 pe-2">
                          <span className="opacity-70 me-1">{item.quantity}x</span>
                          {item.variantName
                            ? `${item.productName} — ${item.variantName}`
                            : item.productName}
                        </span>
                        {show.priceColumn && (
                          <span className="shrink-0 font-bold num">
                            {settings.currency}
                            {fmtAmount(item.total)}
                          </span>
                        )}
                      </div>
                      {show.itemUnitPrice && item.quantity > 1 && (
                        <div className="text-[10px] opacity-60 ps-4">
                          @ {settings.currency}
                          {fmtAmount(item.price)} {t('register.each')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {show.totals && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>{t('register.subtotal').toUpperCase()}:</span>
                      <span className="num">
                        {settings.currency}
                        {fmtAmount(receipt.subtotal)}
                      </span>
                    </div>
                    {receipt.discount > 0 && (
                      <div className="flex justify-between text-amber-700 dark:text-amber-400">
                        <span>{t('register.discount').toUpperCase()}</span>
                        <span className="num">
                          -{settings.currency}
                          {fmtAmount(receipt.discount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>
                        {t('register.tax').toUpperCase()}
                        {receipt.taxRate !== undefined && receipt.taxRate > 0
                          ? ` (${receipt.taxRate}%)`
                          : ''}
                        :
                      </span>
                      <span className="num">
                        {settings.currency}
                        {fmtAmount(receipt.tax)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-900 dark:text-white font-bold pt-3 border-t border-slate-300 dark:border-slate-700 mt-2 text-sm">
                      <span>{t('register.totalPaid')}:</span>
                      <span className="num">
                        {settings.currency}
                        {fmtAmount(receipt.total)}
                      </span>
                    </div>
                    {receipt.discount > 0 && (
                      <div className="text-center font-bold text-amber-700 dark:text-amber-400 border border-dashed border-amber-400/50 rounded py-1 mt-2">
                        {t('register.youSaved')} {settings.currency}
                        {fmtAmount(receipt.discount)}
                      </div>
                    )}
                  </div>
                )}

                {show.paymentDetails && (
                  <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-4 space-y-1.5 text-[10px]">
                    <div className="flex justify-between">
                      <span>{t('register.method')}:</span>
                      <span className="uppercase font-bold">
                        {t(paymentLabelKey(receipt.paymentMethod))}
                      </span>
                    </div>
                    {show.changeDue && receipt.paymentMethod === 'cash' && (
                      <>
                        <div className="flex justify-between">
                          <span>{t('register.cashTenderedReceipt')}:</span>
                          <span>
                            {settings.currency}
                            {fmtAmount(receipt.cashPaid || 0)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-900 dark:text-white font-bold">
                          <span>{t('register.change')}:</span>
                          <span>
                            {settings.currency}
                            {fmtAmount(receipt.cashChange || 0)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {show.loyalty && receipt.customerName && (receipt.pointsEarned ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                    <span>{t('register.pointsEarned')}:</span>
                    <span>{receipt.pointsEarned}</span>
                  </div>
                )}

                {resolvedLayout.footer && (
                  <div className="text-center pt-5 border-t border-dashed border-slate-300 dark:border-slate-700 text-[10px] text-slate-500 dark:text-slate-400">
                    <p className="tracking-widest">{receiptFooter(resolvedLayout.footer)}</p>
                  </div>
                )}

                {show.barcode && showBarcode && (
                  <div className="pt-4 flex flex-col items-center gap-1">
                    <div className="bg-white rounded p-1">
                      <BarcodeSvg data={receipt.id} options={{ height: 40, moduleWidth: 1.4 }} />
                    </div>
                    <span
                      dir="ltr"
                      className="font-mono text-[10px] tracking-wider text-center break-all text-slate-500"
                    >
                      {receipt.id}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="modal-divider-top p-4 space-y-2">
              <div className="flex items-center gap-2">
                {actions.map(({ icon: Icon, label, onClick }) => (
                  <button
                    key={label}
                    onClick={onClick}
                    className="btn-secondary flex-1 gap-1.5 px-1 py-2 rounded-xl text-xs font-medium"
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={onClose}
                className="btn-primary w-full py-2.5 rounded-xl text-xs font-semibold"
              >
                {t('register.newSale')}
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
