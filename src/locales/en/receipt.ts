export const receipt = {
  phone: 'Phone',
  vat: 'VAT',
  status_completed: 'Completed',
  status_partial: 'Partially refunded',
  status_refunded: 'Refunded',
  defaultFooter: 'Thank you for shopping with us!',
  // The receipt as text, for sharing and e-mail.
  number: 'Receipt',
  date: 'Date',
  servedBy: 'Served by',
  customer: 'Customer',
  subtotal: 'Subtotal',
  discount: 'Discount',
  tax: 'Tax',
  total: 'Total',
  paidBy: 'Paid by',
  refunded: 'Refunded',
  // The built-in receipt e-mail. The {placeholders} are filled in per sale.
  emailSubject: 'Receipt {receiptId} — {storeName}',
  emailHeader:
    'Hi {customerName},\n\nThank you for your purchase at {storeName}! Your receipt is below.',
  emailFooter: 'We hope to see you again soon.\n— The {storeName} team',
  emailNoName: 'there',
};
