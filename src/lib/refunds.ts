import { SaleTransaction, RefundedItem } from '../types';
import { DEFAULT_CURRENCY_DIGITS, roundMoney } from './money';
import { orderItemKey, refundedItemKey } from './variants';

/**
 * Units already returned of each line of the sale, in the order of its `items`.
 *
 * A line is known by its place in the sale, not by its product. A plain latte and one with an extra shot are the same
 * product and two lines at two prices; told apart by product and variant alone, returning either one paid back both.
 *
 * Returns recorded up to 1.1.0 carry no line. That version paid back the quantity on every line of the product and
 * variant, so that is how such a return is read: reading it as one line would pay the others a second time.
 */
export function returnedQuantities(tx: Pick<SaleTransaction, 'items' | 'refundedItems'>): number[] {
  return tx.items.map((item, line) => {
    const returned = (tx.refundedItems ?? [])
      .filter((r) =>
        r.line === undefined ? refundedItemKey(r) === orderItemKey(item) : r.line === line,
      )
      .reduce((sum, r) => sum + r.quantity, 0);
    return Math.min(item.quantity, returned);
  });
}

/** Units of each line of the sale that can still be returned, in the order of its `items`. */
export function refundableQuantities(tx: SaleTransaction): number[] {
  const returned = returnedQuantities(tx);
  return tx.items.map((item, line) => item.quantity - returned[line]);
}

/** How many units to return of which lines: a line's place in the sale -> units. */
export type RefundSelection = Record<number, number>;

/**
 * The full effect of a refund: what to pay back now, and the cumulative
 * refund state to persist on the transaction.
 */
export interface RefundComputation {
  refundAmount: number; // currency to return (prorated share of the total incl. tax & discount)
  pointsReversal: number; // delta to apply to the customer's points balance
  refundedItems: RefundedItem[]; // NEW cumulative refunded-items list to persist
  refundedAmount: number; // NEW cumulative refunded currency to persist
  fullyRefunded: boolean; // true once every line has been fully returned
  status: 'partial' | 'refunded';
  appliedItems: number[]; // The exact clamped quantities refunded in this operation, line by line
}

/**
 * Clamps a requested return to what the sale can still give back: never more
 * than a line's remaining quantity, never a fraction, never negative.
 */
function clampToRefundable(remaining: number[], selection: RefundSelection): number[] {
  return remaining.map((left, line) =>
    Math.min(left, Math.max(0, Math.floor(selection[line] ?? 0))),
  );
}

/** What the given units of each line were sold for, before discount and tax. */
function subtotalOf(tx: SaleTransaction, quantities: number[], digits: number): number {
  return roundMoney(
    tx.items.reduce((sum, item, line) => sum + item.price * quantities[line], 0),
    digits,
  );
}

/**
 * Points to move on the customer's balance: the earned points this return
 * reverses, plus — on a full return of a loyalty-paid sale — the redeemed
 * points given back.
 *
 * Like the currency, it is computed as the delta between two cumulative
 * figures rather than on this return alone, so repeated partial refunds cannot
 * drift a point at a time.
 */
function computePointsReversal(
  tx: SaleTransaction,
  priorRefundedSubtotal: number,
  cumulativeSubtotal: number,
  fullyRefunded: boolean,
  loyaltyPointsRate: number,
  loyaltyPointValue?: number,
): number {
  // Points only ever move on a sale with a linked customer. A walk-in has no
  // balance to adjust, and buildSaleTransaction leaves pointsEarned undefined
  // for one — so without this gate the `??` fallback below invents an award
  // nobody received, and the refund screen offers to reverse it. The caller
  // already refuses to apply points without a customerId; deriving 0 here keeps
  // the number it *displays* honest too.
  if (!tx.customerId) return 0;

  const earned = tx.pointsEarned ?? Math.floor(tx.total * loyaltyPointsRate);
  const share = (subtotal: number) =>
    tx.subtotal > 0 ? Math.round(earned * (subtotal / tx.subtotal)) : 0;
  const priorPoints = share(priorRefundedSubtotal);
  const cumulativePoints = Math.max(
    fullyRefunded ? earned : share(cumulativeSubtotal),
    priorPoints,
  );
  let pointsReversal = priorPoints - cumulativePoints;

  if (fullyRefunded && tx.discountType === 'loyalty') {
    // Return only what the redeemed points were actually worth. Sales written
    // before checkout clamped this stored the *requested* point count, which can
    // exceed the redemption the order could absorb — crediting that back would
    // mint points. Deriving from tx.discount caps the reversal for those rows.
    const redeemable =
      loyaltyPointValue && loyaltyPointValue > 0
        ? Math.round(tx.discount / loyaltyPointValue)
        : tx.discountValue;
    pointsReversal += Math.min(tx.discountValue, redeemable);
  }
  return pointsReversal;
}

/**
 * Computes the effect of returning `selection` from a sale.
 * The refund is a proportional share of the *total* so discount and tax are
 * prorated; a full return therefore refunds exactly the total. Earned points
 * are reversed proportionally; redeemed loyalty points are returned only on a
 * full refund (fractional point proration would be arbitrary).
 *
 * `digits` is the store currency's fractional digits (lib/money.ts). It must be
 * the same figure checkout rounded the sale with, or a full return of a dinar
 * sale would prorate to fils-less amounts and miss the total by a few fils.
 */
export function computeRefund(
  tx: SaleTransaction,
  selection: RefundSelection,
  loyaltyPointsRate: number,
  loyaltyPointValue?: number,
  digits: number = DEFAULT_CURRENCY_DIGITS,
): RefundComputation | null {
  const returnedBefore = returnedQuantities(tx);
  const appliedItems = clampToRefundable(refundableQuantities(tx), selection);
  const refundLineSubtotal = subtotalOf(tx, appliedItems, digits);
  if (refundLineSubtotal <= 0) return null; // nothing to refund

  // This return folded into everything already returned. That cumulative view
  // is what gets persisted, and what decides whether the sale is fully refunded.
  const returnedAfter = returnedBefore.map((quantity, line) => quantity + appliedItems[line]);
  const refundedItems: RefundedItem[] = tx.items.flatMap(({ productId, variantId }, line) => {
    const quantity = returnedAfter[line];
    if (quantity <= 0) return [];
    return [variantId ? { productId, variantId, line, quantity } : { productId, line, quantity }];
  });
  const fullyRefunded = tx.items.every((item, line) => returnedAfter[line] >= item.quantity);

  // Refund currency as the delta between the prorated total for everything
  // refunded so far (this op included) and the prorated total already refunded.
  // Rounding at each *cumulative* boundary — not each increment on its own —
  // keeps a piecewise full return summing to exactly tx.total instead of
  // drifting a cent per line. A full return (by quantity) trues up to the total
  // directly, so it is also immune to any rounding in the stored subtotal.
  const prorate = (lineSubtotal: number) => {
    if (tx.subtotal <= 0) return 0;
    return roundMoney(tx.total * (lineSubtotal / tx.subtotal), digits);
  };
  // Both subtotals are rounded to the currency before they are prorated. They
  // are the same money added up in a different order, and floating point makes
  // those two sums differ in the last bit — enough, when the prorated figure
  // sits on a half unit, to round this return's "before" the other way from the
  // previous return's "after" and lose a unit between the two.
  const returnedSubtotal = subtotalOf(tx, returnedBefore, digits);
  // Up to 1.1.0 a sale with two lines of one product could pay back, and take points for, more than the units that
  // came back were worth. What was paid already counts in full, so the rest of that sale never settles it again.
  const paid = tx.refundedAmount ?? 0;
  const priorRefundedSubtotal =
    tx.total > 0 && paid > prorate(returnedSubtotal)
      ? tx.subtotal * (paid / tx.total)
      : returnedSubtotal;
  const cumulativeSubtotal = Math.max(
    roundMoney(returnedSubtotal + refundLineSubtotal, digits),
    priorRefundedSubtotal,
  );
  const cumulativeBefore = prorate(priorRefundedSubtotal);
  const cumulativeAfter = Math.max(
    fullyRefunded ? tx.total : prorate(cumulativeSubtotal),
    cumulativeBefore,
  );
  const refundAmount = roundMoney(cumulativeAfter - cumulativeBefore, digits);

  const pointsReversal = computePointsReversal(
    tx,
    priorRefundedSubtotal,
    cumulativeSubtotal,
    fullyRefunded,
    loyaltyPointsRate,
    loyaltyPointValue,
  );

  // Persist the cumulative prorated figure. It is self-correcting: a row that
  // was missing refundedAmount, or drifted by earlier rounding, still lands on
  // exactly tx.total once every line has been returned.
  const refundedAmount = cumulativeAfter;

  return {
    refundAmount,
    pointsReversal,
    refundedItems,
    refundedAmount,
    fullyRefunded,
    status: fullyRefunded ? 'refunded' : 'partial',
    appliedItems,
  };
}
