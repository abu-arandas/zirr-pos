export const receipt = {
  phone: 'هاتف',
  vat: 'الرقم الضريبي',
  status_completed: 'مكتملة',
  status_partial: 'مستردة جزئياً',
  status_refunded: 'مستردة',
  defaultFooter: 'شكراً لتسوقكم معنا!',
  // The receipt as text, for sharing and e-mail.
  number: 'رقم الإيصال',
  date: 'التاريخ',
  servedBy: 'الموظف',
  customer: 'العميل',
  subtotal: 'المجموع الفرعي',
  discount: 'الخصم',
  tax: 'الضريبة',
  total: 'الإجمالي',
  paidBy: 'طريقة الدفع',
  refunded: 'المبلغ المسترد',
  // The built-in receipt e-mail. The {placeholders} are filled in per sale.
  emailSubject: 'إيصال {receiptId} — {storeName}',
  emailHeader: 'مرحباً {customerName}،\n\nشكراً لشرائكم من {storeName}. تجدون إيصالكم أدناه.',
  emailFooter: 'نتطلع لرؤيتكم مرة أخرى قريباً.\n— فريق {storeName}',
  emailNoName: 'بكم',
};
