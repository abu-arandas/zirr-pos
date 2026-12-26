// A backend-neutral description of a printed receipt: an ordered list of rows,
// each saying what to show and how to emphasise it, with no idea how it will be
// drawn. receiptCanvas.ts turns this into dots for a thermal printer.
//
// Pure and DOM-free, so the whole layout — which blocks appear for a given set
// of ReceiptLayout toggles, what the totals read, how a split payment breaks
// down — is unit-testable without a canvas.

import {
  OrderItem,
  SaleTransaction,
  StoreSettings,
  PrinterConfig,
  ReceiptLayout,
} from '../../types';
import { receiptT, withReceiptLanguage } from './receiptLanguage';
import { currencyDigits, formatMoney } from '../money';
import { receiptNumber } from '../saleLabel';
import { itemLabel, itemModifierNames } from './lineItem';
import {
  formatDateTime,
  receiptFooter,
  resolveCustomerLayout,
  resolveKitchenLayout,
  taxLineLabel,
} from './receiptFormat';

/**
 * Visual weight of a receipt row. Each renderer maps these to its own medium —
 * font weight on canvas, ESC/POS emphasis on a thermal printer.
 */
export type RowStyle = 'normal' | 'bold' | 'muted' | 'title' | 'large';

/**
 * One row of the printer-independent receipt document. The canvas, HTML and
 * ESC/POS renderers all consume this same shape.
 */
export type DocRow =
  // A single run of centered text.
  | { kind: 'center'; text: string; style?: RowStyle }
  // Label on the leading edge, value on the trailing edge. Direction-aware:
  // the canvas renderer flips these for an RTL receipt. `boxed` draws a ruled
  // border around the row — used for the total, which is what a customer
  // actually looks for and which needs to survive faded thermal paper.
  | { kind: 'pair'; label: string; value: string; style?: RowStyle; boxed?: boolean }
  // Free text on the leading edge.
  | { kind: 'line'; text: string; style?: RowStyle }
  | { kind: 'divider' }
  | { kind: 'barcode'; value: string }
  // The store logo. `src` is the operator's uploaded image when there is one;
  // absent means "draw the built-in mark". Carried as a row rather than left to
  // each renderer because it is toggleable (show.logo), and a block that only
  // one renderer knows about is a setting that silently does nothing on the
  // others — which is exactly what happened before this row existed.
  | { kind: 'logo'; src?: string };

// Tender labels, translated. The receipt used to print the raw enum ('cash'),
// which reads as a stray English word on an Arabic receipt.
function payLabel(method: string): string {
  const key = `register.pay${method.charAt(0).toUpperCase()}${method.slice(1)}`;
  return receiptT(key, method.toUpperCase());
}

const money = (cur: string, n: number, digits: number) => formatMoney(n, cur, digits);

/** The customer receipt, as rows. Mirrors buildReceiptHtml's block order. */
/**
 * Builds the customer receipt as renderer-independent rows, honoring the
 * layout's field toggles. Pure — no DOM and no printer bytes.
 */
/**
 * What every section of the receipt needs: the sale, the store, the resolved
 * layout (`show` decides which blocks appear at all), and the currency and date
 * derived from them once.
 */
interface ReceiptContext {
  tx: SaleTransaction;
  settings: StoreSettings;
  layout: ReceiptLayout;
  currency: string;
  /** Fractional digits of the store currency — three for a dinar receipt. */
  digits: number;
  date: Date;
}

/** Store identity above the first rule: logo, name, branch, contact, VAT. */
function pushStoreHeader(rows: DocRow[], { settings, layout: L }: ReceiptContext): void {
  const S = L.show;
  if (L.header) rows.push({ kind: 'center', text: L.header, style: 'bold' });
  if (S.logo) rows.push({ kind: 'logo', src: settings.storeLogo || undefined });
  if (S.storeName) rows.push({ kind: 'center', text: settings.storeName, style: 'title' });
  if (S.branchName && settings.branchName)
    rows.push({ kind: 'center', text: settings.branchName, style: 'muted' });
  if (S.address && settings.storeAddress)
    rows.push({ kind: 'center', text: settings.storeAddress, style: 'muted' });
  if (S.phone && settings.storePhone)
    rows.push({
      kind: 'center',
      text: `${receiptT('receipt.phone')}: ${settings.storePhone}`,
      style: 'muted',
    });
  if (S.taxNumber && settings.taxNumber)
    rows.push({
      kind: 'center',
      text: `${receiptT('receipt.vat')}: ${settings.taxNumber}`,
      style: 'muted',
    });
}

/**
 * When the sale happened, as the layout's date and time toggles ask for it.
 * Shared because the customer receipt and the kitchen ticket both stamp a sale
 * the same way — a ticket that disagreed with its receipt about the time would
 * be the one thing a kitchen dispute turns on.
 */
function pushWhen(rows: DocRow[], layout: ReceiptLayout, date: Date): void {
  const S = layout.show;
  if (S.date)
    rows.push({
      kind: 'pair',
      label: receiptT('history.date'),
      value: formatDateTime(date, layout.dateFormat),
    });
  if (S.time)
    rows.push({
      kind: 'pair',
      label: `${receiptT('receiptCfg.tg_time').toUpperCase()}:`,
      value: formatDateTime(date, layout.timeFormat),
    });
}

/** Which sale this is: when, its number, who rang it up, and for whom. */
function pushSaleMeta(rows: DocRow[], { tx, layout: L, date: d }: ReceiptContext): void {
  const S = L.show;
  pushWhen(rows, L, d);
  if (S.receiptNumber)
    rows.push({
      kind: 'pair',
      label: receiptT('history.receipt'),
      value: receiptNumber(tx),
      style: 'bold',
    });
  if (S.operator && tx.operatorName)
    rows.push({
      kind: 'pair',
      label: receiptT('history.operator'),
      value: tx.operatorName,
    });
  if (S.customer && tx.customerName)
    rows.push({
      kind: 'pair',
      label: receiptT('history.member'),
      value: tx.customerName,
      style: 'bold',
    });
}

/**
 * The modifier sub-lines for one item, if it has any.
 *
 * Indented under the line they belong to, one per row rather than joined into
 * a single run: on a 58mm roll a joined list wraps mid-name, and "No Onions"
 * broken across two lines is exactly the instruction that gets misread.
 */
function pushModifiers(
  rows: DocRow[],
  item: OrderItem,
  show: boolean,
  style: RowStyle = 'muted',
): void {
  if (!show) return;
  for (const name of itemModifierNames(item)) {
    rows.push({ kind: 'line', text: `  • ${name}`, style });
  }
}

/** One row per line item, with the unit price under any multi-unit line. */
function pushItems(rows: DocRow[], { tx, layout: L, currency: cur, digits }: ReceiptContext): void {
  const S = L.show;
  for (const item of tx.items) {
    const name = `${item.quantity}x ${itemLabel(item)}`;
    if (!S.priceColumn) {
      rows.push({ kind: 'line', text: name });
      pushModifiers(rows, item, S.modifiers);
      continue;
    }
    rows.push({ kind: 'pair', label: name, value: money(cur, item.total, digits) });
    pushModifiers(rows, item, S.modifiers);
    if (S.itemUnitPrice && item.quantity > 1) {
      rows.push({
        kind: 'line',
        text: `@ ${money(cur, item.price, digits)} ${receiptT('register.each')}`,
        style: 'muted',
      });
    }
  }
}

/** Item count through to the boxed total, plus the savings line. */
function pushTotals(rows: DocRow[], ctx: ReceiptContext): void {
  const { tx, layout: L, currency: cur, digits } = ctx;
  if (!L.show.totals) return;
  const itemCount = tx.items.reduce((s, i) => s + i.quantity, 0);
  rows.push({
    kind: 'pair',
    label: receiptT('history.itemsUpper'),
    value: String(itemCount),
    style: 'muted',
  });
  rows.push({
    kind: 'pair',
    label: receiptT('history.subtotal'),
    value: money(cur, tx.subtotal, digits),
  });
  if (tx.discount > 0)
    rows.push({
      kind: 'pair',
      label: receiptT('history.discount'),
      value: `-${money(cur, tx.discount, digits)}`,
    });
  const taxLabel = taxLineLabel(tx.taxRate);
  rows.push({
    kind: 'pair',
    label: `${taxLabel}:`,
    value: money(cur, tx.tax, digits),
  });
  rows.push({
    kind: 'pair',
    label: receiptT('history.totalPaid'),
    value: money(cur, tx.total, digits),
    style: 'large',
    boxed: true,
  });
  if (tx.discount > 0)
    rows.push({
      kind: 'center',
      text: `${receiptT('history.savings')} ${money(cur, tx.discount, digits)}`,
      style: 'bold',
    });
}

/** How it was paid: method, split breakdown, change given, points earned. */
function pushPayment(
  rows: DocRow[],
  { tx, layout: L, currency: cur, digits }: ReceiptContext,
): void {
  const S = L.show;
  if (S.paymentDetails) {
    rows.push({
      kind: 'pair',
      label: receiptT('history.payMethod'),
      value: payLabel(tx.paymentMethod),
      style: 'bold',
    });
    if (tx.payments && tx.payments.length > 1) {
      for (const p of tx.payments) {
        rows.push({
          kind: 'pair',
          label: `  ${payLabel(p.method)}`,
          value: money(cur, p.amount, digits),
        });
      }
    }
  }

  const isCash =
    tx.paymentMethod === 'cash' || (tx.payments ?? []).some((p) => p.method === 'cash');
  if (S.changeDue && isCash) {
    rows.push({
      kind: 'pair',
      label: receiptT('history.cashPaid'),
      value: money(cur, tx.cashPaid ?? 0, digits),
    });
    rows.push({
      kind: 'pair',
      label: receiptT('history.cashChange'),
      value: money(cur, tx.cashChange ?? 0, digits),
      style: 'bold',
    });
  }
  if (S.loyalty && tx.customerName && (tx.pointsEarned ?? 0) > 0) {
    rows.push({
      kind: 'pair',
      label: receiptT('history.pointsEarned'),
      value: String(tx.pointsEarned),
      style: 'bold',
    });
  }
}

/** Status, the refund audit trail, the configured footer, and the barcode. */
function pushFooter(rows: DocRow[], { tx, layout: L }: ReceiptContext): void {
  rows.push({
    kind: 'center',
    text: receiptT(`receipt.status_${tx.status}`, tx.status),
    style: 'bold',
  });
  // Who authorised the refund and when. The HTML receipt has always printed
  // this; the thermal path never did, so a reprinted refund slip carried the
  // word "Refunded" and nothing else — no date, no authoriser. That is the
  // audit trail on a money document, and the customer copy is often the only
  // copy that leaves the building.
  if (tx.refundDate) {
    const refundDate = new Date(tx.refundDate);
    if (!Number.isNaN(refundDate.getTime())) {
      rows.push({
        kind: 'center',
        text: `${receiptT('history.refund')} ${formatDateTime(refundDate, L.dateFormat)}`,
        style: 'muted',
      });
    }
  }
  if (tx.refundAuthorizedBy)
    rows.push({
      kind: 'center',
      text: `${receiptT('history.refundAuthBy')} ${tx.refundAuthorizedBy}`,
      style: 'muted',
    });
  if (L.footer) {
    rows.push({ kind: 'center', text: receiptFooter(L.footer), style: 'muted' });
  }
  // The long code is what the books keep. The barcode already prints it; without one it gets a line of its own.
  if (L.show.barcode) rows.push({ kind: 'barcode', value: tx.id });
  else if (L.show.receiptNumber && tx.saleNumber !== undefined)
    rows.push({ kind: 'center', text: tx.id, style: 'muted' });
}

/**
 * Builds the customer receipt as renderer-independent rows, honouring the
 * layout's field toggles. Pure — no DOM and no printer bytes. Mirrors
 * buildReceiptHtml's block order, so the thermal and HTML receipts stay the
 * same document in two media.
 */
export function buildReceiptDoc(
  tx: SaleTransaction,
  settings: StoreSettings,
  printerConfig: PrinterConfig,
  layout?: ReceiptLayout,
): DocRow[] {
  // In the store's receipt language, whatever language the till is in.
  return withReceiptLanguage(printerConfig, () =>
    receiptDocRows(tx, settings, printerConfig, layout),
  );
}

function receiptDocRows(
  tx: SaleTransaction,
  settings: StoreSettings,
  printerConfig: PrinterConfig,
  layout?: ReceiptLayout,
): DocRow[] {
  const ctx: ReceiptContext = {
    tx,
    settings,
    layout: resolveCustomerLayout(layout, printerConfig),
    currency: settings.currency,
    digits: currencyDigits(settings),
    date: new Date(tx.date),
  };
  const rows: DocRow[] = [];

  // The rules are part of the receipt's shape, not decoration, so they stay
  // here where the order of the sections is visible rather than hiding inside
  // whichever section happens to come first or last.
  pushStoreHeader(rows, ctx);
  rows.push({ kind: 'divider' });
  pushSaleMeta(rows, ctx);
  rows.push({ kind: 'divider' });
  pushItems(rows, ctx);
  rows.push({ kind: 'divider' });
  pushTotals(rows, ctx);
  pushPayment(rows, ctx);
  rows.push({ kind: 'divider' });
  pushFooter(rows, ctx);

  return rows;
}

/** The kitchen ticket, as rows. Items in large type, no prices, no payment. */
/**
 * Builds a kitchen ticket as renderer-independent rows: order identity and
 * items only, with no pricing.
 */
export function buildKitchenDoc(
  tx: SaleTransaction,
  settings: StoreSettings,
  stationName?: string,
  layout?: ReceiptLayout,
): DocRow[] {
  const L = resolveKitchenLayout(layout);
  const S = L.show;
  const d = new Date(tx.date);
  const rows: DocRow[] = [];

  const title = stationName
    ? stationName.toUpperCase()
    : receiptT('receiptCfg.kitchenTitle').toUpperCase();
  rows.push({ kind: 'center', text: `*** ${title} ***`, style: 'title' });
  if (L.header) rows.push({ kind: 'center', text: L.header, style: 'bold' });
  if (S.storeName) rows.push({ kind: 'center', text: settings.storeName });
  rows.push({ kind: 'divider' });

  if (S.receiptNumber)
    rows.push({
      kind: 'pair',
      label: `${receiptT('receiptCfg.tg_receiptNumber').toUpperCase()}:`,
      value: receiptNumber(tx),
      style: 'bold',
    });
  pushWhen(rows, L, d);
  if (S.operator && tx.operatorName)
    rows.push({
      kind: 'pair',
      label: receiptT('history.operator'),
      value: tx.operatorName,
    });
  if (S.customer && tx.customerName)
    rows.push({
      kind: 'pair',
      label: receiptT('history.customer'),
      value: tx.customerName,
    });
  rows.push({ kind: 'divider' });

  for (const item of tx.items) {
    rows.push({ kind: 'line', text: `${item.quantity}x ${itemLabel(item)}`, style: 'large' });
    // Not 'muted' here, unlike the customer receipt. A modifier IS the
    // instruction on a kitchen ticket — "No Onions" is the whole reason the
    // ticket differs from the menu — so it prints at normal weight rather than
    // in the small type reserved for a customer's price breakdown.
    pushModifiers(rows, item, S.modifiers, 'normal');
  }

  rows.push({ kind: 'divider' });
  rows.push({
    kind: 'center',
    text: `${tx.items.reduce((s, i) => s + i.quantity, 0)} ${receiptT('history.itemsUpper').replace(':', '')}`,
    style: 'bold',
  });
  if (L.footer) rows.push({ kind: 'center', text: L.footer, style: 'muted' });

  return rows;
}

/** Every piece of text in a doc, for the needsRaster check. */
/**
 * Flattens a document to its visible text runs. Used by tests and by the
 * translation checks to assert what actually reaches the paper.
 */
export function docStrings(rows: DocRow[]): string[] {
  const out: string[] = [];
  for (const r of rows) {
    if (r.kind === 'center' || r.kind === 'line') out.push(r.text);
    else if (r.kind === 'pair') out.push(r.label, r.value);
    else if (r.kind === 'barcode') out.push(r.value);
  }
  return out;
}
