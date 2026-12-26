import { ShoppingBag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BarcodeSvg } from '../BarcodeSvg';
import type { PrinterConfig, ReceiptLayout, SaleTransaction, StoreSettings } from '../../types';
import { receiptFooter, resolveCustomerLayout } from '../../lib/printing/receiptFormat';
import { safeImageUrl } from '../../lib/imageUrl';
import { useMoney } from '../../lib/useMoney';
import { showDateTime } from '../../lib/formatDate';
import { paymentLabelKey } from '../../lib/paymentLabel';
import { receiptNumber } from '../../lib/saleLabel';

interface ReceiptPreviewProps {
  receipt: SaleTransaction;
  settings: StoreSettings;
  printerConfig: PrinterConfig;
  receiptLayout: ReceiptLayout;
}

/** The sale as the customer's paper receipt shows it. What reaches a printer is built in lib/printing. */
export function ReceiptPreview({
  receipt,
  settings,
  printerConfig,
  receiptLayout,
}: ReceiptPreviewProps) {
  const { amount: fmtAmount } = useMoney();
  const { t } = useTranslation();
  const resolvedLayout = resolveCustomerLayout(receiptLayout, printerConfig);
  const { show } = resolvedLayout;
  const { showBarcode } = printerConfig;

  return (
    <div
      id="thermal-receipt"
      className="paper bg-card border-x border-y-[6px] border-dashed border-border rounded-card p-4 space-y-4 font-mono text-xs text-foreground"
    >
      <div className="text-center border-b border-dashed border-border pb-4">
        {show.logo && (
          <div className="flex justify-center mb-3">
            {safeImageUrl(settings.storeLogo) ? (
              <img
                src={safeImageUrl(settings.storeLogo)}
                alt={t('receiptCfg.tg_logo')}
                className="h-8 w-auto object-contain grayscale opacity-80"
                referrerPolicy="no-referrer"
              />
            ) : (
              <ShoppingBag size={28} className="text-foreground" />
            )}
          </div>
        )}
        {show.storeName && (
          <h4 className="font-bold text-foreground text-base uppercase tracking-widest">
            {settings.storeName}
          </h4>
        )}
        {show.address && settings.storeAddress && (
          <p className="text-xs text-muted-foreground mt-2">{settings.storeAddress}</p>
        )}
        {show.phone && settings.storePhone && (
          <p className="text-xs text-muted-foreground">{settings.storePhone}</p>
        )}
      </div>

      <div className="space-y-1.5 text-xs border-b border-dashed border-border pb-4">
        {show.date && (
          <div className="flex justify-between">
            <span>{t('history.date')}</span>
            <span>{showDateTime(receipt.date)}</span>
          </div>
        )}
        {show.receiptNumber && (
          <div className="flex justify-between gap-3">
            <span>{t('register.receipt').toUpperCase()}:</span>
            <span dir="ltr" className="num min-w-0 break-all text-end font-semibold">
              {receiptNumber(receipt)}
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
          <div className="flex justify-between text-good font-bold mt-1">
            <span>{t('register.member')}:</span>
            <span>{receipt.customerName}</span>
          </div>
        )}
      </div>

      <div className="space-y-2 border-b border-dashed border-border pb-4">
        {receipt.items.map((item, idx) => (
          <div key={idx}>
            <div className="flex justify-between items-start gap-4">
              <span className="flex-1 pe-2">
                <span className="me-1">{item.quantity}x</span>
                {item.variantName ? `${item.productName} — ${item.variantName}` : item.productName}
              </span>
              {show.priceColumn && (
                <span className="shrink-0 font-bold num">
                  {settings.currency}
                  {fmtAmount(item.total)}
                </span>
              )}
            </div>
            {show.itemUnitPrice && item.quantity > 1 && (
              <div className="text-xs ps-4">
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
            <div className="flex justify-between text-warn">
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
              {receipt.taxRate !== undefined && receipt.taxRate > 0 ? ` (${receipt.taxRate}%)` : ''}
              :
            </span>
            <span className="num">
              {settings.currency}
              {fmtAmount(receipt.tax)}
            </span>
          </div>
          <div className="flex justify-between text-foreground font-bold pt-3 border-t border-border mt-2 text-sm">
            <span>{t('register.totalPaid')}:</span>
            <span className="num">
              {settings.currency}
              {fmtAmount(receipt.total)}
            </span>
          </div>
          {receipt.discount > 0 && (
            <div className="text-center font-bold text-warn border border-dashed border-warn/50 rounded-control py-1 mt-2">
              {t('register.youSaved')} {settings.currency}
              {fmtAmount(receipt.discount)}
            </div>
          )}
        </div>
      )}

      {show.paymentDetails && (
        <div className="border-t border-dashed border-border pt-4 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span>{t('register.method')}:</span>
            <span className="uppercase font-bold">{t(paymentLabelKey(receipt.paymentMethod))}</span>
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
              <div className="flex justify-between text-foreground font-bold">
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
        <div className="flex justify-between text-good font-bold">
          <span>{t('register.pointsEarned')}:</span>
          <span>{receipt.pointsEarned}</span>
        </div>
      )}

      {resolvedLayout.footer && (
        <div className="text-center pt-5 border-t border-dashed border-border text-xs text-muted-foreground">
          <p className="tracking-widest">{receiptFooter(resolvedLayout.footer)}</p>
        </div>
      )}

      {show.barcode && showBarcode && (
        <div className="pt-4 flex flex-col items-center gap-1">
          <div className="bg-white rounded-control p-1">
            <BarcodeSvg data={receipt.id} options={{ height: 40, moduleWidth: 1.4 }} />
          </div>
          <span
            dir="ltr"
            className="font-mono text-xs tracking-wider text-center break-all text-muted-foreground"
          >
            {receipt.id}
          </span>
        </div>
      )}
      {!(show.barcode && showBarcode) && show.receiptNumber && receipt.saleNumber !== undefined && (
        <p dir="ltr" className="text-center break-all text-muted-foreground">
          {receipt.id}
        </p>
      )}
    </div>
  );
}
