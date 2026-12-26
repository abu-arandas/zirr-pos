import { PrinterConfig, ReceiptEmailTemplate, SaleTransaction, StoreSettings } from '../types';
import { DEFAULT_EMAIL_TEMPLATE } from './emailTemplate';
import { showDateTime } from './formatDate';
import { currencyDigits, formatMoney } from './money';
import { paymentLabelKey } from './paymentLabel';
import { receiptNumber } from './saleLabel';
import {
  receiptIsRtl,
  receiptLanguage,
  receiptT,
  withReceiptLanguage,
} from './printing/receiptLanguage';

/** Only the part of the printer settings that says which language receipts use. */
type ReceiptLanguageConfig = Pick<PrinterConfig, 'receiptLanguage'>;

/**
 * Plain-text receipt for digital delivery (email body / share / clipboard), in
 * the language the store prints its receipts in. No DOM.
 */
export function receiptPlainText(
  tx: SaleTransaction,
  settings: StoreSettings,
  config?: ReceiptLanguageConfig,
): string {
  return withReceiptLanguage(config, () => {
    const rtl = receiptIsRtl();
    // Plain text has no dir attribute, so the direction travels in the text: a
    // mark that keeps each Arabic line right to left, whatever it starts with,
    // and one that keeps the minus sign in front of its amount.
    const line = (text: string) => (rtl && text ? `\u200F${text}` : text);
    const money = (n: number) =>
      `${rtl ? '\u200E' : ''}${n < 0 ? '-' : ''}${formatMoney(Math.abs(n), settings.currency, currencyDigits(settings))}`;
    const pair = (key: string, value: string) => `${receiptT(`receipt.${key}`)}: ${value}`;
    const rule = '--------------------------------';

    const lines: string[] = [settings.storeName];
    if (settings.storeAddress) lines.push(settings.storeAddress);
    if (settings.storePhone) lines.push(rtl ? `\u200E${settings.storePhone}` : settings.storePhone);
    lines.push('');
    lines.push(pair('number', receiptNumber(tx)));
    lines.push(pair('date', showDateTime(tx.date, receiptLanguage())));
    if (tx.operatorName) lines.push(pair('servedBy', tx.operatorName));
    if (tx.customerName) lines.push(pair('customer', tx.customerName));
    lines.push(rule);
    for (const item of tx.items) {
      const name = item.variantName
        ? `${item.productName} — ${item.variantName}`
        : item.productName;
      lines.push(`${item.quantity} × ${name}: ${money(item.total)}`);
    }
    lines.push(rule);
    lines.push(pair('subtotal', money(tx.subtotal)));
    if (tx.discount > 0) lines.push(pair('discount', money(-tx.discount)));
    lines.push(pair('tax', money(tx.tax)));
    lines.push(pair('total', money(tx.total)));
    lines.push(pair('paidBy', receiptT(paymentLabelKey(tx.paymentMethod))));
    if (tx.payments && tx.payments.length > 1) {
      for (const p of tx.payments) {
        lines.push(`  ${receiptT(paymentLabelKey(p.method))}: ${money(p.amount)}`);
      }
    }
    if (tx.refundedAmount) lines.push(pair('refunded', money(tx.refundedAmount)));
    lines.push('');
    lines.push(receiptT('receipt.defaultFooter'));
    // The long code is what the store's records go by.
    if (tx.saleNumber !== undefined) lines.push(rtl ? `\u200E${tx.id}` : tx.id);
    return lines.map(line).join('\n');
  });
}

/**
 * Which delivery path shareReceipt actually took, so the UI can confirm
 * accurately rather than always claiming it shared.
 */
export type ShareOutcome = 'shared' | 'copied' | 'error';

/**
 * Shares the receipt via the Web Share API when available, otherwise copies the
 * text to the clipboard. Returns which happened so the UI can confirm.
 */
export async function shareReceipt(
  tx: SaleTransaction,
  settings: StoreSettings,
  config?: ReceiptLanguageConfig,
): Promise<ShareOutcome> {
  const text = receiptPlainText(tx, settings, config);
  const title = `${settings.storeName} — ${receiptNumber(tx)}`;
  try {
    const nav = navigator as Navigator & {
      share?: (data: { title?: string; text?: string }) => Promise<void>;
    };
    if (nav.share) {
      await nav.share({ title, text });
      return 'shared';
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
    return 'error';
  } catch (e) {
    // A user-cancelled share throws AbortError — treat as a non-error no-op.
    if (e instanceof DOMException && e.name === 'AbortError') return 'shared';
    console.error('Share receipt failed:', e);
    return 'error';
  }
}

/**
 * Fills {placeholder} tokens in an email template string from the sale.
 * Unknown tokens are left as-is so a typo is visible rather than silently
 * swallowed. Supported: {storeName} {receiptId} {date} {total} {customerName}.
 */
export function renderEmailTemplate(
  template: string,
  tx: SaleTransaction,
  settings: StoreSettings,
): string {
  const values: Record<string, string> = {
    storeName: settings.storeName,
    receiptId: receiptNumber(tx),
    date: showDateTime(tx.date, receiptLanguage()),
    total: formatMoney(tx.total, settings.currency, currencyDigits(settings)),
    customerName: tx.customerName || receiptT('receipt.emailNoName'),
  };
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

/**
 * A rendered receipt email, ready to hand to a mail client.
 */
export interface ReceiptEmail {
  subject: string;
  body: string;
}

/**
 * The e-mail wording to send. A field the store never rewrote is still the
 * built-in English, so it is swapped for the same sentence in the receipt's
 * language; the store's own words are left as typed.
 */
export function localizedEmailTemplate(template: ReceiptEmailTemplate): ReceiptEmailTemplate {
  return swapWording(template, DEFAULT_EMAIL_TEMPLATE, builtInEmailWords());
}

/**
 * The e-mail wording to save: the reverse, so built-in text that was edited and
 * put back goes on following the receipt language.
 */
export function storedEmailTemplate(typed: ReceiptEmailTemplate): ReceiptEmailTemplate {
  return swapWording(typed, builtInEmailWords(), DEFAULT_EMAIL_TEMPLATE);
}

function builtInEmailWords(): ReceiptEmailTemplate {
  return {
    subject: receiptT('receipt.emailSubject'),
    header: receiptT('receipt.emailHeader'),
    footer: receiptT('receipt.emailFooter'),
  };
}

/** Each field that still reads as in `from`, replaced by the same one in `to`. */
function swapWording(
  template: ReceiptEmailTemplate,
  from: ReceiptEmailTemplate,
  to: ReceiptEmailTemplate,
): ReceiptEmailTemplate {
  const pick = (field: keyof ReceiptEmailTemplate) =>
    template[field] === from[field] ? to[field] : template[field];
  return { subject: pick('subject'), header: pick('header'), footer: pick('footer') };
}

/**
 * Assembles the full email: rendered header, the plain-text receipt, rendered
 * footer. No DOM. Without a template it falls back to the bare receipt with the
 * built-in subject.
 */
export function buildReceiptEmail(
  tx: SaleTransaction,
  settings: StoreSettings,
  template?: ReceiptEmailTemplate,
  config?: ReceiptLanguageConfig,
): ReceiptEmail {
  return withReceiptLanguage(config, () => {
    const body = receiptPlainText(tx, settings);
    if (!template) {
      const subject = renderEmailTemplate(receiptT('receipt.emailSubject'), tx, settings);
      return { subject, body };
    }
    const words = localizedEmailTemplate(template);
    const parts = [
      renderEmailTemplate(words.header, tx, settings).trim(),
      body,
      renderEmailTemplate(words.footer, tx, settings).trim(),
    ].filter(Boolean);
    return {
      subject: renderEmailTemplate(words.subject, tx, settings),
      body: parts.join('\n\n'),
    };
  });
}

/**
 * Opens the OS mail client with a pre-filled receipt (to the customer if known).
 */
export function emailReceipt(
  tx: SaleTransaction,
  settings: StoreSettings,
  toEmail?: string,
  template?: ReceiptEmailTemplate,
  config?: ReceiptLanguageConfig,
): void {
  const { subject, body } = buildReceiptEmail(tx, settings, template, config);
  const to = toEmail ? encodeURIComponent(toEmail) : '';
  const url = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = url;
}
