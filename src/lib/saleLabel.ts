import type { SaleTransaction } from '../types';

/** The first number a till gives a sale. Four figures from the start, so that it never looks like a quantity. */
export const FIRST_SALE_NUMBER = 1001;

/** Characters of the long code that are enough to tell two sales apart on a screen. */
const SHORT_CODE = 11;

/**
 * What a sale is called on the screen and in conversation: its number, or the start of its long code for one
 * that was made before sales had numbers.
 */
export function saleLabel(sale: Pick<SaleTransaction, 'id' | 'saleNumber'>): string {
  return sale.saleNumber === undefined ? sale.id.slice(0, SHORT_CODE) : String(sale.saleNumber);
}

/** What a receipt says it is: the number, or the whole code where there is none. */
export function receiptNumber(sale: Pick<SaleTransaction, 'id' | 'saleNumber'>): string {
  return sale.saleNumber === undefined ? sale.id : String(sale.saleNumber);
}

/** The number after every one of these, and never one that was given out before. */
export function nextSaleNumber(current: number, sales: Pick<SaleTransaction, 'saleNumber'>[]) {
  return sales.reduce((next, { saleNumber = 0 }) => Math.max(next, saleNumber + 1), current);
}
