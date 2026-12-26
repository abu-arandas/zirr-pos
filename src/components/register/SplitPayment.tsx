import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Payment, PaymentMethod } from '../../types';
import { moneyTolerance } from '../../lib/money';
import { useMoney } from '../../lib/useMoney';

/**
 * The amount box on one split-tender line.
 *
 * It holds the operator's raw KEYSTROKES and reports the parsed number
 * upwards, rather than being driven straight off the number. Bound to the
 * number, the box could not be typed into left to right: "0" parses to 0,
 * `value={amount || ''}` rendered that as empty, React put the empty string
 * back in the box, and "0.50" was simply unreachable. The same applies to a
 * trailing decimal point — "4." parses to 4 and was rewritten to "4" under the
 * caret before the operator could type the pence.
 *
 * The number stays authoritative: when it changes from outside (a line
 * removed, a sale reset) and disagrees with what is typed, the text resyncs.
 */
function SplitAmountInput({
  amount,
  currency,
  label,
  onChange,
}: {
  amount: number;
  currency: string;
  label: string;
  onChange: (amount: number) => void;
}) {
  const { amount: fmtAmount, step: moneyStep } = useMoney();

  const [text, setText] = useState(() => (amount === 0 ? '' : fmtAmount(amount)));
  const [seenAmount, setSeenAmount] = useState(amount);

  // Adjusted during render rather than in an effect — React's own pattern for
  // state that follows a prop. An effect would render once with the stale text,
  // then again to correct it, and the rows are keyed by index: removing a line
  // reuses this instance with a different line's amount, so that first render
  // would briefly show the removed line's figure.
  if (amount !== seenAmount) {
    setSeenAmount(amount);
    const typed = Number.parseFloat(text);
    // Only when the number genuinely disagrees with what is typed, so "4." and
    // "0.5" survive their own keystrokes.
    if ((Number.isFinite(typed) ? typed : 0) !== amount) {
      setText(amount === 0 ? '' : fmtAmount(amount));
    }
  }

  return (
    <div className="flex-1 flex items-center px-3">
      <span className="text-muted-foreground font-semibold text-sm">{currency}</span>
      <input
        type="number"
        step={moneyStep}
        min="0"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = Number.parseFloat(e.target.value);
          onChange(Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
        }}
        aria-label={label}
        className="flex-1 bg-transparent text-foreground text-base font-semibold px-2 py-2.5 focus:outline-none w-full"
        placeholder={fmtAmount(0)}
      />
    </div>
  );
}

interface SplitPaymentProps {
  payments: Payment[];
  /** What the lines leave open; below zero when they come to more than the total. */
  remaining: number;
  onAdd: () => void;
  onUpdate: (index: number, patch: Partial<Payment>) => void;
  onRemove: (index: number) => void;
}

/** One payment made in several ways: a line for each, and what is still open. */
export function SplitPayment({
  payments,
  remaining,
  onAdd,
  onUpdate,
  onRemove,
}: SplitPaymentProps) {
  const { currency, money, digits } = useMoney();
  // Half the smallest unit of the store currency, not a fixed half-cent: on a
  // dinar terminal a split 0.004 short is short, and the checkout refuses it.
  const tolerance = moneyTolerance(digits);
  const { t } = useTranslation();

  return (
    <div className="space-y-2.5">
      {payments.map((payment, index) => (
        <div key={index} className="flex items-center gap-2">
          <div className="field-shell flex-1 flex items-center rounded-card overflow-hidden transition-colors">
            <select
              value={payment.method}
              onChange={(e) => onUpdate(index, { method: e.target.value as PaymentMethod })}
              aria-label={t('register.method')}
              className="field-shell-divider h-main bg-transparent text-sm font-semibold ps-3 pe-7 text-foreground focus:outline-none cursor-pointer"
            >
              <option value="cash">{t('register.payCash')}</option>
              <option value="card">{t('register.payCard')}</option>
              <option value="mobile">{t('register.payMobile')}</option>
              <option value="gift">{t('register.payGift')}</option>
            </select>
            <SplitAmountInput
              amount={payment.amount}
              currency={currency}
              label={t('register.amountToPay')}
              onChange={(amount) => onUpdate(index, { amount })}
            />
          </div>
          <button
            onClick={() => onRemove(index)}
            disabled={payments.length <= 1}
            aria-label={t('register.removePayment')}
            className="icon-btn size-main rounded-control hover:bg-muted hover:text-bad disabled:opacity-25"
          >
            <X size={18} />
          </button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          onClick={onAdd}
          className="btn-dashed-add text-sm font-semibold px-4 rounded-control"
        >
          + {t('register.addPayment')}
        </button>
        <span
          id="split-remaining"
          aria-live="polite"
          className={`badge px-3 py-1.5 text-base font-semibold num ${
            Math.abs(remaining) < tolerance ? 'badge-good' : 'badge-warn'
          }`}
        >
          {remaining > tolerance
            ? `${t('register.remaining')}: ${money(remaining)}`
            : remaining < -tolerance
              ? `${t('register.changeDue')}: ${money(-remaining)}`
              : t('register.splitBalanced')}
        </span>
      </div>
    </div>
  );
}
