import { useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cleanAmount } from '../../lib/cashPad';
import {
  countTotal,
  EMPTY_COUNT,
  type Denominations,
  type DrawerCount,
} from '../../lib/denominations';
import { useModalA11y } from '../../lib/useModalA11y';
import { useMoney } from '../../lib/useMoney';
import { ModalShell } from '../shared/ModalShell';

export interface CountDrawerModalProps {
  denominations: Denominations;
  currency: string;
  /** Where an earlier count was left, so that it can be corrected. */
  initial: DrawerCount;
  onClose: () => void;
  onDone: (count: DrawerCount, total: number) => void;
}

/**
 * The drawer counted note by note. It shows what the count comes to and never what is expected, so that the
 * second cannot steer the first.
 */
export function CountDrawerModal({
  denominations,
  currency,
  initial,
  onClose,
  onDone,
}: CountDrawerModalProps) {
  const { t } = useTranslation();
  const { amount, digits } = useMoney();
  const modalRef = useModalA11y(true, onClose);
  const [pieces, setPieces] = useState(initial.pieces);
  const [otherText, setOtherText] = useState(initial.other > 0 ? String(initial.other) : '');

  const count: DrawerCount = { pieces, other: parseFloat(otherText) || 0 };
  const total = countTotal(count, digits);
  const setQuantity = (value: number, quantity: number) =>
    setPieces((all) => ({ ...all, [value]: Math.max(0, quantity) }));

  const column = (title: string, values: readonly number[]) => (
    <section>
      <h4 className="section-title mb-1.5">{title}</h4>
      <ul className="space-y-1.5">
        {values.map((value) => {
          const quantity = pieces[value] ?? 0;
          return (
            <li key={value} className="flex items-center gap-2">
              <span className="num w-16 shrink-0 text-end font-semibold">
                {value < 1 ? amount(value) : value}
              </span>
              <div className="flex items-center rounded-control border border-border">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('shift.oneLess', { value: `${currency}${amount(value)}` })}
                  disabled={quantity === 0}
                  onClick={() => setQuantity(value, quantity - 1)}
                >
                  <Minus size={16} />
                </button>
                <input
                  id={`count-${value}`}
                  inputMode="numeric"
                  aria-label={t('shift.howMany', { value: `${currency}${amount(value)}` })}
                  value={quantity === 0 ? '' : quantity}
                  placeholder="0"
                  onChange={(e) =>
                    setQuantity(value, Number(cleanAmount(e.target.value, 0).slice(0, 4)))
                  }
                  className="num h-touch w-12 bg-transparent text-center text-base font-semibold focus:outline-none"
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('shift.oneMore', { value: `${currency}${amount(value)}` })}
                  onClick={() => setQuantity(value, quantity + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
              <span className="num min-w-0 flex-1 text-end text-sm text-muted-foreground">
                {quantity > 0 && amount(value * quantity)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <ModalShell
      id="count-drawer-modal"
      modalRef={modalRef}
      titleId="count-drawer-title"
      className="w-full max-w-2xl max-h-full flex flex-col overflow-hidden rounded-window border border-border bg-card shadow-lg"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border py-2 ps-5 pe-2">
        <h3 id="count-drawer-title" className="page-title">
          {t('shift.countDrawer')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('register.close')}
          className="icon-btn"
        >
          <X size={16} />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-4 overflow-y-auto p-5 sm:grid-cols-2">
        {column(t('shift.notes'), denominations.notes)}
        <div className="space-y-4">
          {denominations.coins.length > 0 && column(t('shift.coins'), denominations.coins)}
          <div>
            <label htmlFor="count-other" className="label mb-1.5 block">
              {t('shift.otherAmount')}
            </label>
            <input
              id="count-other"
              inputMode="decimal"
              value={otherText}
              placeholder={amount(0)}
              onChange={(e) => setOtherText(cleanAmount(e.target.value, digits))}
              className="field num w-full"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-5 py-3">
        <button
          type="button"
          className="btn-secondary"
          disabled={total === 0}
          onClick={() => {
            setPieces(EMPTY_COUNT.pieces);
            setOtherText('');
          }}
        >
          {t('shift.countAgain')}
        </button>
        <p
          className="flex items-baseline gap-3 max-sm:order-first max-sm:w-full max-sm:justify-between"
          aria-live="polite"
        >
          <span className="text-sm text-muted-foreground">{t('shift.inTheDrawer')}</span>
          <span id="count-total" className="num text-2xl font-semibold">
            {currency}
            {amount(total)}
          </span>
        </p>
        <button
          id="use-count-btn"
          type="button"
          className="btn-primary btn-main"
          onClick={() => onDone(count, total)}
        >
          {t('shift.useTotal')}
        </button>
      </div>
    </ModalShell>
  );
}
