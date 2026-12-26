// Pure helpers for configurable receipts: a small token date/time formatter, the
// preset option lists the Receipt Settings UI offers, and the default / legacy
// layouts. DOM-free and deterministic so it unit-tests like the other lib/*
// helpers. The renderers (escpos.ts, receipt/, print/) consume these.

import { PrinterConfig, ReceiptLayout, ReceiptToggles } from '../../types';
import { receiptLanguage, receiptT, type ReceiptLang } from './receiptLanguage';

/**
 * The TAX line's label, without its trailing colon.
 *
 * The percentage comes from the sale, never from current settings. A sale is
 * taxed once, at the rate in force that day, so a receipt reprinted after the
 * rate changes has to show what was actually charged — reading settings here is
 * how a $2.00 tax line came to be labelled "TAX (16%)" on a sale rung up at 10%.
 *
 * A sale written before the rate was recorded has none to show, so the label is
 * bare. The rate is not recoverable from the stored figures: tax is rounded to
 * the cent, and on a small order several rates land on the same amount — 8.5%
 * and 9% both turn $1.00 into $0.09. A guess on a tax document is worse than an
 * omission, and the tax amount itself, which is the figure that matters, prints
 * either way.
 */
export function taxLineLabel(taxRate: number | undefined): string {
  const base = receiptT('history.tax').replace(':', '');
  return taxRate !== undefined && taxRate > 0 ? `${base} (${taxRate}%)` : base;
}

/**
 * Formats a date with a subset of the familiar yyyy/MM/dd HH:mm tokens. Longer
 * tokens are matched first (yyyy before yy, MM before M, …) so patterns like
 * 'yyyy-MM-dd' and 'h:mm a' resolve correctly. Unknown characters pass through
 * as literal separators.
 *
 * `a` is the meridiem in the receipt's language: AM/PM in English, ص/م in
 * Arabic, so an Arabic receipt carries no stray English word in its time.
 */
export function formatDateTime(
  date: Date,
  pattern: string,
  lang: ReceiptLang = receiptLanguage(),
): string {
  const h24 = date.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const pad = (n: number) => String(n).padStart(2, '0');
  const map: Record<string, string> = {
    yyyy: String(date.getFullYear()),
    yy: pad(date.getFullYear() % 100),
    MM: pad(date.getMonth() + 1),
    M: String(date.getMonth() + 1),
    dd: pad(date.getDate()),
    d: String(date.getDate()),
    HH: pad(h24),
    H: String(h24),
    hh: pad(h12),
    h: String(h12),
    mm: pad(date.getMinutes()),
    m: String(date.getMinutes()),
    ss: pad(date.getSeconds()),
    s: String(date.getSeconds()),
    a: lang === 'ar' ? (h24 < 12 ? 'ص' : 'م') : h24 < 12 ? 'AM' : 'PM',
  };
  return pattern.replace(/yyyy|yy|MM|M|dd|d|HH|H|hh|h|mm|m|ss|s|a/g, (tok) => map[tok] ?? tok);
}

/**
 * Preset options surfaced in the settings dropdowns (with a live sample).
 */
export const DATE_FORMATS = ['yyyy-MM-dd', 'dd/MM/yyyy', 'MM/dd/yyyy', 'dd-MM-yyyy'];
/**
 * Time patterns offered in the settings dropdown.
 */
export const TIME_FORMATS = ['h:mm a', 'HH:mm', 'hh:mm a', 'HH:mm:ss'];
/**
 * Fonts offered for the receipt, and the whitelist safeFontFamily validates
 * against before a stored value reaches a <style> block.
 */
export const RECEIPT_FONTS = ['monospace', 'Arial', 'Courier New', 'Tahoma', 'Times New Roman'];

/**
 * The receipt document interpolates the font name straight into a <style>
 * block, and one of its render targets is a same-origin window.open() print
 * window. A stored value containing `</style><script>` would therefore execute
 * with the app's origin. The settings UI only ever offers RECEIPT_FONTS, but
 * the value is persisted in IndexedDB and arrives here as plain text, so it is
 * re-checked against the whitelist at render time rather than trusted.
 */
export function safeFontFamily(fontFamily: string | undefined): string {
  return fontFamily && RECEIPT_FONTS.includes(fontFamily) ? fontFamily : 'monospace';
}

/**
 * Physical width of each supported roll, in millimetres.
 */
export const ROLL_MM: Record<'58mm' | '80mm', number> = { '58mm': 58, '80mm': 80 };

/**
 * Side margin the receipt document leaves inside the roll, in millimetres.
 *
 * Shared rather than restated per file because the barcode fit is calculated
 * against it: if the margin here and the padding in the stylesheet drifted
 * apart, the symbol would be sized for a width the page does not actually give
 * it, and CSS would quietly scale it back down — which is the failure the fit
 * exists to prevent.
 */
export const RECEIPT_MARGIN_MM = 3;

/**
 * Width available to receipt content on a roll, in millimetres.
 */
export function printableWidthMm(paperSize: '58mm' | '80mm'): number {
  return ROLL_MM[paperSize] - RECEIPT_MARGIN_MM * 2;
}

/**
 * Every receipt field enabled — the starting point for a new layout and the
 * fallback for one that predates a newly added toggle.
 */
export function allTogglesOn(): ReceiptToggles {
  return {
    logo: true,
    storeName: true,
    branchName: true,
    address: true,
    phone: true,
    taxNumber: true,
    date: true,
    time: true,
    receiptNumber: true,
    operator: true,
    customer: true,
    itemUnitPrice: true,
    modifiers: true,
    priceColumn: true,
    totals: true,
    paymentDetails: true,
    changeDue: true,
    loyalty: true,
    barcode: true,
  };
}

/** The footer a new store starts with. Saved as this sentence, in English. */
export const DEFAULT_RECEIPT_FOOTER = 'Thank you for shopping with us!';

/**
 * The footer to print, for the renderers to call. A store that never wrote its
 * own gets the built-in sentence in the receipt's language; its own words are
 * left as typed.
 */
export function receiptFooter(footer: string): string {
  return footer === DEFAULT_RECEIPT_FOOTER ? receiptT('receipt.defaultFooter') : footer;
}

/**
 * The footer to save. Settings shows the built-in sentence translated, so one
 * that was edited and put back has to be saved as the built-in again, or it
 * would stop following the receipt language.
 */
export function storedReceiptFooter(typed: string): string {
  return typed === receiptT('receipt.defaultFooter') ? DEFAULT_RECEIPT_FOOTER : typed;
}

/**
 * A sensible starting customer receipt: everything on except the two newly
 * added blocks (branch name, tax number), which stay off until an operator
 * fills those store fields in.
 */
export function defaultReceiptLayout(): ReceiptLayout {
  return {
    header: '',
    footer: DEFAULT_RECEIPT_FOOTER,
    fontFamily: 'monospace',
    fontSizePx: 12,
    dateFormat: 'yyyy-MM-dd',
    timeFormat: 'h:mm a',
    show: { ...allTogglesOn(), branchName: false, taxNumber: false },
  };
}

/**
 * The kitchen ticket only needs what the line cooks read: items, order id, time,
 * who rang it. Prices, totals, payment, logo, address, tax and barcode are off.
 */
export function defaultKitchenLayout(): ReceiptLayout {
  return {
    header: '',
    footer: '',
    fontFamily: 'monospace',
    fontSizePx: 16,
    dateFormat: 'yyyy-MM-dd',
    timeFormat: 'HH:mm',
    show: {
      ...allTogglesOn(),
      logo: false,
      branchName: false,
      address: false,
      phone: false,
      taxNumber: false,
      date: false,
      itemUnitPrice: false,
      // modifiers deliberately stays ON: it is the one thing a kitchen ticket
      // exists to carry that the menu does not already say.
      priceColumn: false,
      totals: false,
      paymentDetails: false,
      changeDue: false,
      loyalty: false,
      barcode: false,
    },
  };
}

/**
 * Behavior for a renderer called without an explicit layout: preserve the
 * pre-settings output exactly — everything on, footer/barcode taken from the
 * PrinterConfig, and the two brand-new blocks (branch, tax number) left off
 * since they never printed before.
 */
export function legacyLayout(printerConfig: PrinterConfig): ReceiptLayout {
  return {
    ...defaultReceiptLayout(),
    footer: printerConfig.footerMessage,
    show: {
      ...allTogglesOn(),
      branchName: false,
      taxNumber: false,
      barcode: printerConfig.showBarcode,
    },
  };
}

/**
 * The customer layout to print with, falling back to the legacy paper-size
 * default for a store that has never customised one.
 */
export function resolveCustomerLayout(
  layout: ReceiptLayout | undefined,
  printerConfig: PrinterConfig,
): ReceiptLayout {
  return layout ?? legacyLayout(printerConfig);
}

/**
 * The kitchen layout to print with, falling back to the built-in default.
 */
export function resolveKitchenLayout(layout: ReceiptLayout | undefined): ReceiptLayout {
  return layout ?? defaultKitchenLayout();
}
