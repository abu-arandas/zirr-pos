import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, X, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CashMovementType, StoreSettings } from '../../types';
import { useShiftStore } from '../../stores/shiftStore';
import { useAuthStore } from '../../stores/authStore';
import { playSuccessChime } from '../../lib/audioFeedback';
import { notify } from '../../lib/utils/ui';
import { ModalShell } from '../shared/ModalShell';
import { useMoney } from '../../lib/useMoney';

interface CashMovementModalProps {
  initialType?: CashMovementType;
  settings: StoreSettings;
  onClose: () => void;
}

/** Quick-pick reasons, as translation keys under `shift.reasons`. The chosen text is saved in the operator's language. */
const COMMON_REASONS: Record<CashMovementType, string[]> = {
  pay_in: ['floatTopUp', 'coinRoll', 'changeTopUp', 'overpayment'],
  pay_out: ['supplierCash', 'ingredientRun', 'tipsPayout', 'cleaningSupplies', 'courierFee'],
};

const PRESET_AMOUNTS = [10, 20, 50, 100];

/**
 * Records a pay-in or pay-out against the open shift.
 *
 * Every movement is written through the shift store rather than adjusting a
 * drawer total directly, so the Z-report reconciles counted cash against a
 * movement it can name instead of an unexplained variance.
 */
export function CashMovementModal({
  initialType = 'pay_out',
  settings,
  onClose,
}: CashMovementModalProps) {
  const { amount: fmtAmount, step: moneyStep } = useMoney();

  const { t } = useTranslation();
  const [type, setType] = useState<CashMovementType>(initialType);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);
  const addCashMovement = useShiftStore((s) => s.addCashMovement);

  useEffect(() => {
    modalRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  const currentUser = useAuthStore((s) => s.currentUser);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      notify(t('shift.invalidAmount'));
      return;
    }
    if (!reason.trim()) {
      notify(t('shift.reasonRequired'));
      return;
    }

    addCashMovement({
      type,
      amount: parsedAmount,
      reason: reason.trim(),
      performedBy: currentUser?.name || 'Cashier',
    });

    playSuccessChime();
    notify(type === 'pay_in' ? t('shift.payInRecorded') : t('shift.payOutRecorded'));
    onClose();
  };

  const isPayIn = type === 'pay_in';

  return (
    <ModalShell
      id="cash-movement-modal"
      modalRef={modalRef}
      titleId="cash-movement-title"
      className="w-full max-w-md p-6"
      compactAnimation
    >
      <>
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div
              className={`size-8 rounded-lg flex items-center justify-center ${
                isPayIn
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              }`}
            >
              {isPayIn ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
            </div>
            <div>
              <h3 id="cash-movement-title" className="font-semibold text-foreground text-base">
                {t('shift.cashMovement')}
              </h3>
              <p className="text-[11px] text-muted-foreground">{t('shift.cashMovementHint')}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="size-8 inline-flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg"
          >
            <X size={16} />
          </button>
        </div>

        {/* Type Toggle */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-secondary/80 rounded-xl my-4 border border-border">
          <button
            type="button"
            onClick={() => setType('pay_in')}
            className={`py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
              isPayIn
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowDownLeft size={14} />
            <span>{t('shift.payInDeposit')}</span>
          </button>
          <button
            type="button"
            onClick={() => setType('pay_out')}
            className={`py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
              !isPayIn
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowUpRight size={14} />
            <span>{t('shift.payOutExpense')}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Amount input */}
          <div>
            <label
              htmlFor="cash-movement-amount"
              className="text-xs font-medium text-muted-foreground block mb-1"
            >
              {t('shift.amountLabel', { currency: settings.currency.trim() })}
            </label>
            <div className="flex items-center gap-2 bg-background border border-border rounded-xl px-3.5 focus-within:border-foreground">
              <span className="text-muted-foreground font-mono text-sm">
                {settings.currency.trim()}
              </span>
              <input
                id="cash-movement-amount"
                type="number"
                step={moneyStep}
                min={moneyStep}
                required
                autoFocus
                placeholder={fmtAmount(0)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="min-w-0 flex-1 bg-transparent py-2.5 text-base font-mono font-bold text-foreground focus:outline-none"
              />
            </div>

            {/* Quick preset chips */}
            <div className="flex items-center gap-2 mt-2">
              {PRESET_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmount(String(amt))}
                  className="flex-1 py-1 rounded-lg border border-border bg-secondary hover:bg-muted text-xs font-mono font-medium transition-colors"
                >
                  <span className="num">
                    +{settings.currency}
                    {amt}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Reason input */}
          <div>
            <label
              htmlFor="cash-movement-reason"
              className="text-xs font-medium text-muted-foreground block mb-1"
            >
              {t('shift.reasonLabel')}
            </label>
            <input
              id="cash-movement-reason"
              type="text"
              required
              placeholder={t('shift.reasonPlaceholder')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none focus:border-foreground mb-2"
            />

            {/* Reason presets */}
            <div className="flex flex-wrap gap-1.5">
              {COMMON_REASONS[type].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(t(`shift.reasons.${preset}`))}
                  className="text-[10px] px-2 py-0.5 rounded-md border border-border/80 bg-secondary/50 hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                >
                  {t(`shift.reasons.${preset}`)}
                </button>
              ))}
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 rounded-xl text-xs font-medium"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className={`h-9 px-5 rounded-xl text-xs font-semibold flex items-center gap-1.5 active:scale-[0.98] text-white shadow-xs ${
                isPayIn ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              <Check size={14} className="stroke-3" />
              <span>{isPayIn ? t('shift.confirmPayIn') : t('shift.confirmPayOut')}</span>
            </button>
          </div>
        </form>
      </>
    </ModalShell>
  );
}
