import type { PaymentMethod } from '../types';

/**
 * The translation key for how a sale was paid. The screens used to print the
 * stored value itself, so an Arabic till showed CASH and CARD in its history.
 */
export function paymentLabelKey(method: PaymentMethod): string {
  return `register.pay${method.charAt(0).toUpperCase()}${method.slice(1)}`;
}
