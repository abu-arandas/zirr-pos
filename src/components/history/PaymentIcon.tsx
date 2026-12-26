import { CreditCard, DollarSign, Smartphone, Gift, Award } from 'lucide-react';

/**
 * The payment-method glyph, shared by the payment filter chips and the method
 * column of the transaction table so the two can never drift apart.
 */
export function PaymentIcon({ method }: { method: string }) {
  switch (method) {
    case 'card':
      return <CreditCard size={13} className="text-info" />;
    case 'cash':
      return <DollarSign size={13} className="text-good" />;
    case 'mobile':
      return <Smartphone size={13} className="text-special" />;
    case 'gift':
      return <Gift size={13} className="text-warn" />;
    case 'loyalty':
      return <Award size={13} className="text-good" />;
    default:
      return <CreditCard size={13} className="text-muted-foreground" />;
  }
}
