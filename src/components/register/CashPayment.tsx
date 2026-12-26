import { useState } from 'react';
import { motion } from 'motion/react';
import { Delete } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cleanAmount, likelyNotes, pressPadKey, type PadKey } from '../../lib/cashPad';
import { useMoney } from '../../lib/useMoney';

/** Laid out like a calculator, and the same way round in Arabic. */
const PAD_KEYS: PadKey[] = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'];

interface CashPaymentProps {
  totalAmount: number;
  /** The cash handed over, as typed. */
  cashText: string;
  onCashChange: (text: string) => void;
}

/**
 * Taking cash: Exact and the likely notes for one tap, a number pad for anything else, and the change in the
 * largest figures on the screen, because it is what the cashier counts out.
 */
export function CashPayment({ totalAmount, cashText, onCashChange }: CashPaymentProps) {
  const { currency, amount: fmtAmount, digits, round } = useMoney();
  const { t } = useTranslation();
  // A note is a whole answer, so the next key starts a new amount instead of adding to it.
  const [isKeying, setIsKeying] = useState(false);

  const received = parseFloat(cashText) || 0;
  const difference = round(received - totalAmount);
  const isShort = cashText !== '' && difference < 0;

  const choose = (amount: number) => {
    setIsKeying(false);
    onCashChange(fmtAmount(amount));
  };
  const press = (key: PadKey) => {
    setIsKeying(true);
    onCashChange(pressPadKey(isKeying ? cashText : '', key, digits));
  };

  const noteButton = (amount: number, label?: string) => {
    // Whether it was tapped or keyed in: 20 and 20.000 are the same note.
    const isReceived = cashText !== '' && received === amount;
    return (
      <motion.button
        key={label ?? amount}
        whileTap={{ scale: 0.96 }}
        onClick={() => choose(amount)}
        aria-pressed={isReceived}
        className={`quick-cash-btn h-key rounded-control px-1 text-lg font-semibold ${
          isReceived ? 'chosen' : ''
        }`}
      >
        {label && <span className="block text-sm leading-tight">{label}</span>}
        <span className="num leading-tight">{fmtAmount(amount)}</span>
      </motion.button>
    );
  };

  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_15rem]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          {noteButton(totalAmount, t('register.exactCash'))}
          {likelyNotes(totalAmount, digits).map((amount) => noteButton(amount))}
        </div>

        <label className="input-shell flex h-14 items-center justify-between gap-3 rounded-card px-3">
          <span className="shrink-0 text-sm font-medium text-muted-foreground">
            {t('register.cashTendered')}
          </span>
          <input
            id="cash-tendered-input"
            // Not a number field: that one empties itself while "5." is being typed. The pad beside it stands in
            // for the keyboard a touch screen would otherwise bring up over the window.
            type="text"
            inputMode="none"
            autoComplete="off"
            dir="ltr"
            placeholder={fmtAmount(0)}
            value={cashText}
            onChange={(e) => {
              setIsKeying(true);
              onCashChange(cleanAmount(e.target.value, digits));
            }}
            className="num w-full min-w-0 bg-transparent text-end text-2xl font-semibold text-foreground focus:outline-none"
          />
        </label>

        <div
          id="change-due"
          aria-live="polite"
          className="flex flex-1 flex-col items-center justify-center rounded-card border border-border bg-muted/40 p-3 text-center"
        >
          <span className="text-sm font-medium text-muted-foreground">
            {isShort ? t('register.stillDue') : t('register.changeDue')}
          </span>
          <span
            className={`num text-5xl font-semibold leading-tight ${isShort ? 'text-warn' : 'text-foreground'}`}
          >
            {fmtAmount(isShort ? -difference : Math.max(0, difference))}
          </span>
          <span className="text-sm font-medium text-muted-foreground">{currency}</span>
        </div>
      </div>

      <div
        role="group"
        aria-label={t('register.numberPad')}
        dir="ltr"
        className="grid grid-cols-3 grid-rows-4 gap-2"
      >
        {PAD_KEYS.map((key) => (
          <motion.button
            key={key}
            whileTap={{ scale: 0.94 }}
            onClick={() => press(key)}
            // A currency without small change has no use for the point.
            disabled={key === '.' && digits === 0}
            aria-label={key === 'back' ? t('register.deleteDigit') : undefined}
            className="pad-key quick-cash-btn num flex min-h-key items-center justify-center rounded-control text-2xl font-semibold disabled:opacity-30"
          >
            {key === 'back' ? <Delete size={24} /> : key}
          </motion.button>
        ))}
      </div>
    </div>
  );
}
