import { CashMovement, RefundRecord, SaleTransaction, Shift } from '../types';
import { DEFAULT_CURRENCY_DIGITS, roundMoney } from './money';
import { tenderBreakdown } from './payments';

/**
 * Net cash that petty-cash movements put into (or took out of) the drawer.
 * Pay-ins add, pay-outs subtract; amounts are stored unsigned.
 */
export function netCashMovements(
  movements: readonly CashMovement[],
  digits: number = DEFAULT_CURRENCY_DIGITS,
): number {
  return roundMoney(
    movements.reduce((sum, m) => sum + (m.type === 'pay_in' ? m.amount : -m.amount), 0),
    digits,
  );
}

/**
 * Net cash a sale contributes to the drawer: cash tendered minus change given.
 * For a single-cash sale that equals the total; for a split sale it's the cash
 * tender line(s) minus change; card/mobile/gift contribute nothing.
 */
export function cashKept(tx: SaleTransaction, digits: number = DEFAULT_CURRENCY_DIGITS): number {
  return tenderBreakdown(tx, digits).cash ?? 0;
}

/** Money one shift paid back, and the sale it was paid back against. */
export interface ShiftRefund {
  sale: SaleTransaction;
  amount: number;
}

/** What a shift has to account for: the sales it rang up and the refunds it paid. */
export interface ShiftActivity {
  sales: SaleTransaction[];
  refunds: ShiftRefund[];
}

/**
 * Everything returned on a sale so far.
 *
 * `status` outranks `refundedAmount`, because a sale can carry the status
 * without the figure: refundedAmount was added after refunds already existed,
 * so a fully refunded sale from an older install has status 'refunded' and no
 * amount at all. Reading the amount alone made such a row report its entire
 * tender as taken on the document that reconciles the drawer.
 */
function refundedTotal(tx: SaleTransaction): number {
  return tx.status === 'refunded' ? tx.total : (tx.refundedAmount ?? 0);
}

/**
 * Collects one shift's sales and refunds.
 *
 * A refund belongs to the shift whose drawer paid it, which is not always the
 * shift that made the sale. Yesterday's sale returned today comes out of
 * today's cash: counting it against yesterday changed a Z-report that had
 * already been counted and closed, and left today's drawer short by an amount
 * no report explained.
 *
 * Whatever was refunded without a record on this terminal — before records
 * existed, or on another till — has no known drawer, so it stays with the sale.
 */
export function shiftActivity(
  shiftId: string,
  transactions: readonly SaleTransaction[],
  refunds: readonly RefundRecord[],
): ShiftActivity {
  const recorded = new Map<string, number>();
  for (const refund of refunds) {
    recorded.set(refund.transactionId, (recorded.get(refund.transactionId) ?? 0) + refund.amount);
  }

  const activity: ShiftActivity = { sales: [], refunds: [] };
  const saleById = new Map<string, SaleTransaction>();
  for (const sale of transactions) {
    saleById.set(sale.id, sale);
    if (sale.shiftId !== shiftId) continue;
    activity.sales.push(sale);
    const unrecorded = refundedTotal(sale) - (recorded.get(sale.id) ?? 0);
    if (unrecorded > 0) activity.refunds.push({ sale, amount: unrecorded });
  }
  for (const refund of refunds) {
    if (refund.shiftId !== shiftId) continue;
    // Deleting a sale from history takes its refund with it, as it always has.
    const sale = saleById.get(refund.transactionId);
    if (sale) activity.refunds.push({ sale, amount: refund.amount });
  }
  return activity;
}

/**
 * Z-report figures for one shift. `expectedCash` closes over the tallies so
 * the caller supplies only the opening float.
 */
export interface ShiftSummary {
  saleCount: number;
  grossSales: number; // sum of sale totals (net of refunds)
  cashSales: number; // gross cash taken in (refunds tracked separately in cashRefunds)
  cardSales: number;
  mobileSales: number;
  giftSales: number;
  cashRefunds: number; // cash paid back out
  /**
   * What the drawer should hold at close.
   *
   * `movements` is a parameter rather than something the caller adds on
   * afterwards, because adding it afterwards is exactly what went wrong: the
   * Shift screen did `expectedCash(float) + payIns - payOuts` while the printed
   * Z-report called `expectedCash(float)` alone, so any petty-cash movement put
   * a different expected figure on the screen and on the document that
   * reconciles the till. One function, one answer.
   */
  expectedCash: (openingFloat: number, movements?: readonly CashMovement[]) => number;
}

/**
 * Tallies one shift's activity (see shiftActivity) into the figures a Z-report
 * needs. Refunds reduce gross sales; the cash part of a refund reduces the
 * drawer.
 *
 * `digits` is the store currency's fractional digits (lib/money.ts); the drawer
 * has to be reconciled to the same precision the sales were rung up at.
 */
export function summarizeShift(
  { sales, refunds }: ShiftActivity,
  digits: number = DEFAULT_CURRENCY_DIGITS,
): ShiftSummary {
  let grossSales = 0;
  let cashSales = 0;
  let cardSales = 0;
  let mobileSales = 0;
  let giftSales = 0;
  let cashRefunds = 0;

  for (const sale of sales) {
    grossSales += sale.total;

    // Every method's real contribution, which sums to the sale's total. The
    // non-cash lines used to be taken from sale.paymentMethod — the DOMINANT
    // tender — at the sale's full value, while cash came from the actual tender
    // lines. A £30 sale split £10 cash / £20 card therefore printed CASH 10 and
    // CARD 30, so the breakdown on the drawer-reconciliation document
    // overstated the day's tender by the cash half of every split sale.
    const tenders = tenderBreakdown(sale, digits);
    cashSales += tenders.cash ?? 0;
    cardSales += tenders.card ?? 0;
    mobileSales += tenders.mobile ?? 0;
    giftSales += tenders.gift ?? 0;
  }

  for (const { sale, amount } of refunds) {
    if (sale.total <= 0) continue;
    grossSales -= amount;

    // Prorated across the methods in the ratio the sale took them. A refund has
    // no tender lines of its own, so the sale's own mix is the only defensible
    // split — and it is what makes a fully refunded sale net to zero in every
    // column at once.
    const share = amount / sale.total;
    const tenders = tenderBreakdown(sale, digits);
    // Cash sales stay GROSS, with refunds carried separately in cashRefunds:
    // the drawer took the notes and then gave some back, and a Z-report that
    // silently netted them would not show the operator either movement.
    cashRefunds += (tenders.cash ?? 0) * share;
    cardSales -= (tenders.card ?? 0) * share;
    mobileSales -= (tenders.mobile ?? 0) * share;
    giftSales -= (tenders.gift ?? 0) * share;
  }

  const round = (n: number) => roundMoney(n, digits);
  return {
    saleCount: sales.length,
    grossSales: round(grossSales),
    cashSales: round(cashSales),
    cardSales: round(cardSales),
    mobileSales: round(mobileSales),
    giftSales: round(giftSales),
    cashRefunds: round(cashRefunds),
    expectedCash: (openingFloat: number, movements: readonly CashMovement[] = []) =>
      round(
        openingFloat + round(cashSales) - round(cashRefunds) + netCashMovements(movements, digits),
      ),
  };
}

/** The cash that should be in a shift's drawer right now. */
export function drawerCash(
  shift: Shift,
  transactions: readonly SaleTransaction[],
  refunds: readonly RefundRecord[],
  movements: readonly CashMovement[],
  digits: number = DEFAULT_CURRENCY_DIGITS,
): number {
  return summarizeShift(shiftActivity(shift.id, transactions, refunds), digits).expectedCash(
    shift.openingFloat,
    movements.filter((movement) => movement.shiftId === shift.id),
  );
}
