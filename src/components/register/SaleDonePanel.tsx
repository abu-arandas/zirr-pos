import { useEffect, useRef, type ComponentType } from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PrinterConfig, ReceiptLayout, SaleTransaction, StoreSettings } from '../../types';
import { PRESS } from '../../lib/motion';
import { useMoney } from '../../lib/useMoney';
import { paymentLabelKey } from '../../lib/paymentLabel';
import { saleLabel } from '../../lib/saleLabel';
import Logo from '../Logo';
import { PrintFailedNote } from '../PrintFailedNote';
import { ReceiptPreview } from './ReceiptPreview';

/** One thing to do with the receipt — print, email, share — as an icon, label and handler. */
export interface ReceiptAction {
  icon: ComponentType<{ size?: number }>;
  label: string;
  onClick: () => void;
}

interface SaleDonePanelProps {
  sale: SaleTransaction;
  settings: StoreSettings;
  printerConfig: PrinterConfig;
  receiptLayout: ReceiptLayout;
  actions: ReceiptAction[];
  /** Why this sale's receipt did not print, while nobody has dealt with it. */
  printFailure: string | null;
  onPrintAgain: () => void;
  onDismissFailure: () => void;
  /** The next order is in the cart already: it was rung up before this table's bill was paid. */
  cartIsWaiting: boolean;
  onClose: () => void;
}

/**
 * The sale just made, in the cart's place: the change to hand back, and the receipt. The products stay within
 * reach beside it, and the next one tapped or scanned begins the next sale.
 */
export function SaleDonePanel({
  sale,
  settings,
  printerConfig,
  receiptLayout,
  actions,
  printFailure,
  onPrintAgain,
  onDismissFailure,
  cartIsWaiting,
  onClose,
}: SaleDonePanelProps) {
  const { currency, amount: fmtAmount, money } = useMoney();
  const { t } = useTranslation();

  // The button that was pressed is gone, so the keyboard and a screen reader carry on from here.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus({ preventScroll: true }), [sale.id]);

  const isCash = sale.cashPaid !== undefined;
  const figure = fmtAmount(isCash ? (sale.cashChange ?? 0) : sale.total);

  return (
    <aside
      ref={panel}
      id="sale-done-panel"
      tabIndex={-1}
      aria-labelledby="sale-done-title sale-done-figure"
      className="app-panel flex flex-col h-full shrink-0 relative z-10 w-72 xl:w-[22.5rem] border-s border-border bg-card outline-none"
    >
      <div className="shrink-0 flex items-center gap-3 p-3 border-b border-border">
        <span className="size-11 shrink-0 rounded-full bg-good text-good-foreground flex items-center justify-center">
          <Check size={22} strokeWidth={2.5} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="sale-done-title" className="page-title">
            {t('register.sold')}
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {t('register.receipt')}{' '}
            <span dir="ltr" className="num">
              {saleLabel(sale)}
            </span>
          </p>
        </div>
      </div>

      <div id="sale-done-figure" className="shrink-0 px-3 py-3 text-center border-b border-border">
        <p className="text-sm font-medium text-muted-foreground">
          {isCash ? t('register.changeDue') : t(paymentLabelKey(sale.paymentMethod))}
        </p>
        {/* The till's one celebration, on screen only: the Zirr button presses in once, beside what to hand back.
            Over in a quarter of a second, and the next sale does not wait for it. */}
        <div className="flex items-center justify-center gap-2">
          <motion.span key={sale.id} id="sale-done-mark" className="shrink-0" {...PRESS}>
            <Logo size={32} />
          </motion.span>
          <p
            className={`num font-semibold leading-tight text-foreground ${
              figure.length > 7 ? 'text-4xl' : 'text-5xl'
            }`}
          >
            {figure}
          </p>
        </div>
        <p className="text-sm font-medium text-muted-foreground">{currency}</p>
        {isCash && (
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-start text-sm text-muted-foreground">
            <dt>{t('register.total')}</dt>
            <dd className="num">{money(sale.total)}</dd>
            <dt>{t('register.cashTendered')}</dt>
            <dd className="num">{money(sale.cashPaid ?? 0)}</dd>
          </dl>
        )}
      </div>

      {printFailure && (
        <PrintFailedNote
          message={printFailure}
          onPrintAgain={onPrintAgain}
          onDismiss={onDismissFailure}
          className="mx-3 mt-3"
        />
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        <ReceiptPreview
          receipt={sale}
          settings={settings}
          printerConfig={printerConfig}
          receiptLayout={receiptLayout}
        />
      </div>

      <div className="shrink-0 p-3 space-y-2 border-t border-border">
        <div className="grid grid-cols-2 gap-2">
          {actions.map(({ icon: Icon, label, onClick }, index) => (
            <button
              key={label}
              onClick={onClick}
              // Without a kitchen there are three, and the first takes the whole row.
              className={`btn-secondary px-1 ${
                index === 0 && actions.length % 2 === 1 ? 'col-span-2' : ''
              }`}
            >
              <Icon size={16} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <motion.button
          id="new-sale-btn"
          whileTap={{ scale: 0.98 }}
          onClick={onClose}
          className="btn-primary btn-main w-full"
        >
          {cartIsWaiting ? t('register.backToCart') : t('register.newSale')}
        </motion.button>
        {!cartIsWaiting && (
          <p className="text-center text-xs text-muted-foreground">{t('register.nextSaleHint')}</p>
        )}
      </div>
    </aside>
  );
}
