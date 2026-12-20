// A representative sale for the receipt preview and the test print, so either
// shows every block a layout toggle can switch on or off: a multi-quantity
// line, a discount, cash change, loyalty points and a member.
//
// The names follow the receipt's language. A test receipt is how a store finds
// out whether its printer can draw Arabic, so an Arabic one has to carry
// Arabic names, not English ones under Arabic labels.

import type { SaleTransaction } from '../../types';
import type { ReceiptLang } from './receiptLanguage';

const NAMES: Record<ReceiptLang, { items: [string, string]; customer: string; operator: string }> =
  {
    en: { items: ['Cappuccino', 'Croissant'], customer: 'Sara A.', operator: 'Cashier 1' },
    ar: { items: ['كابتشينو', 'كرواسون'], customer: 'سارة أ.', operator: 'كاشير 1' },
  };

/** A sample sale dated `date`, with names in `lang`. Never saved anywhere. */
export function sampleReceiptTx(lang: ReceiptLang, date: Date = new Date()): SaleTransaction {
  const names = NAMES[lang];
  return {
    id: 'INV-1452',
    date: date.toISOString(),
    items: [
      {
        productId: 'p1',
        productName: names.items[0],
        price: 4.5,
        cost: 1,
        quantity: 2,
        total: 9.0,
      },
      {
        productId: 'p2',
        productName: names.items[1],
        price: 3.0,
        cost: 0.8,
        quantity: 1,
        total: 3.0,
      },
    ],
    subtotal: 12.0,
    discount: 1.0,
    discountType: 'fixed',
    discountValue: 1,
    tax: 1.1,
    total: 12.1,
    paymentMethod: 'cash',
    cashPaid: 15,
    cashChange: 2.9,
    customerId: 'c1',
    customerName: names.customer,
    operatorName: names.operator,
    pointsEarned: 12,
    status: 'completed',
  };
}
