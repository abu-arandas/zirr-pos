import { useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye } from 'lucide-react';
import { PrinterConfig, ReceiptLayout, ReceiptToggles } from '../types';
import { useSettingsStore } from '../stores/settingsStore';
import {
  DATE_FORMATS,
  TIME_FORMATS,
  RECEIPT_FONTS,
  formatDateTime,
  receiptFooter,
  storedReceiptFooter,
} from '../lib/printing/receiptFormat';
import { receiptPreviewDoc } from '../lib/printing/receipt';
import { resolveReceiptLanguage, withReceiptLanguage } from '../lib/printing/receiptLanguage';
import { sampleReceiptTx } from '../lib/printing/sampleReceipt';

interface ReceiptSettingsPanelProps {
  kind: 'customer' | 'kitchen';
  layout: ReceiptLayout;
  onChange: (layout: ReceiptLayout) => void;
  /**
   * The printer settings to preview with, when they are still being edited.
   * Without it the preview uses the saved ones, so a paper width or receipt
   * language changed above would not show until it was saved.
   */
  printerConfig?: PrinterConfig;
}

// Which toggles are worth surfacing for each receipt kind. The kitchen ticket
// deliberately omits money/branding fields.
const TOGGLE_KEYS: Record<'customer' | 'kitchen', (keyof ReceiptToggles)[]> = {
  customer: [
    'logo',
    'storeName',
    'branchName',
    'address',
    'phone',
    'taxNumber',
    'date',
    'time',
    'receiptNumber',
    'operator',
    'customer',
    'priceColumn',
    'itemUnitPrice',
    'modifiers',
    'totals',
    'paymentDetails',
    'changeDue',
    'loyalty',
    'barcode',
  ],
  kitchen: ['storeName', 'receiptNumber', 'date', 'time', 'operator', 'customer', 'modifiers'],
};

/**
 * Editor for one receipt layout — which fields print and in what order —
 * shared by the customer-receipt and kitchen-ticket settings.
 */
export default function ReceiptSettingsPanel({
  kind,
  layout,
  onChange,
  printerConfig: printerConfigOverride,
}: ReceiptSettingsPanelProps) {
  const { t } = useTranslation();
  const settings = useSettingsStore((s) => s.settings);
  const savedPrinterConfig = useSettingsStore((s) => s.printerConfig);
  const printerConfig = printerConfigOverride ?? savedPrinterConfig;

  const now = useMemo(() => new Date(), []);
  // Resolved on every render, outside the memo, because 'Same as the app'
  // changes with the app's language while printerConfig stays the same object.
  const receiptLang = resolveReceiptLanguage(printerConfig);
  const previewDoc = useMemo(
    () =>
      receiptPreviewDoc(
        sampleReceiptTx(receiptLang, now),
        settings,
        { ...printerConfig, receiptLanguage: receiptLang },
        layout,
        kind,
      ),
    [settings, printerConfig, receiptLang, layout, kind, now],
  );

  const setField = <K extends keyof ReceiptLayout>(key: K, value: ReceiptLayout[K]) =>
    onChange({ ...layout, [key]: value });
  const setToggle = (key: keyof ReceiptToggles, value: boolean) =>
    onChange({ ...layout, show: { ...layout.show, [key]: value } });

  const previewWidth = printerConfig.paperSize === '58mm' ? 240 : 322;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">
      {/* Controls */}
      <div className="space-y-5">
        {/* Header / footer */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Labeled label={t('receiptCfg.header')}>
            <input
              value={layout.header}
              onChange={(e) => setField('header', e.target.value)}
              placeholder={t(
                kind === 'kitchen' ? 'receiptCfg.kitchenTitle' : 'receiptCfg.headerPlaceholder',
              )}
              className={INPUT}
            />
          </Labeled>
          <Labeled label={t('receiptCfg.footer')}>
            <input
              value={withReceiptLanguage(printerConfig, () => receiptFooter(layout.footer))}
              onChange={(e) =>
                setField(
                  'footer',
                  withReceiptLanguage(printerConfig, () => storedReceiptFooter(e.target.value)),
                )
              }
              placeholder={t('receiptCfg.footerPlaceholder')}
              className={INPUT}
            />
          </Labeled>
        </div>

        {/* Typography */}
        <div className="grid grid-cols-2 gap-4">
          <Labeled label={t('receiptCfg.font')}>
            <select
              value={layout.fontFamily}
              onChange={(e) => setField('fontFamily', e.target.value)}
              className={INPUT}
            >
              {RECEIPT_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label={t('receiptCfg.fontSize')}>
            <input
              type="number"
              min={8}
              max={40}
              value={layout.fontSizePx}
              onChange={(e) =>
                setField('fontSizePx', Math.max(8, Math.min(40, Number(e.target.value) || 12)))
              }
              className={INPUT}
            />
          </Labeled>
          <Labeled
            label={`${t('receiptCfg.dateFormat')} · ${formatDateTime(now, layout.dateFormat)}`}
          >
            <select
              value={layout.dateFormat}
              onChange={(e) => setField('dateFormat', e.target.value)}
              className={INPUT}
            >
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled
            label={`${t('receiptCfg.timeFormat')} · ${formatDateTime(now, layout.timeFormat)}`}
          >
            <select
              value={layout.timeFormat}
              onChange={(e) => setField('timeFormat', e.target.value)}
              className={INPUT}
            >
              {TIME_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Labeled>
        </div>

        {/* Field toggles */}
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground mb-2">
            {t('receiptCfg.fields')}
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {TOGGLE_KEYS[kind].map((key) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={Boolean(layout.show[key])}
                  onChange={(e) => setToggle(key, e.target.checked)}
                  className="accent-foreground size-3.5 shrink-0 rounded border-border"
                />
                <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors truncate">
                  {t(`receiptCfg.tg_${key}`)}
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Live preview */}
      <div className="lg:sticky lg:top-0 self-start">
        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
          <Eye size={12} /> {t('receiptCfg.preview')}
        </p>
        <div className="rounded-xl overflow-x-auto border border-border bg-white shadow-xs">
          <iframe
            title={t('receiptCfg.preview')}
            srcDoc={previewDoc}
            style={{ '--preview-width': `${previewWidth}px` } as CSSProperties}
            className="preview-frame h-95 bg-white block"
            sandbox=""
          />
        </div>
      </div>
    </div>
  );
}

const INPUT =
  'w-full bg-secondary/40 border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-foreground/50 transition-colors';

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
