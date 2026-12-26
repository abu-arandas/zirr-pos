import { Search, Filter } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PaymentIcon } from './PaymentIcon';
import type { HistoryDateFilter, HistoryStatusFilter } from './useHistoryFilters';
import { paymentLabelKey } from '../../lib/paymentLabel';
import type { PaymentMethod } from '../../types';

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'card', 'mobile', 'gift'];

export interface HistoryFiltersProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statusFilter: HistoryStatusFilter;
  onStatusChange: (value: HistoryStatusFilter) => void;
  dateFilter: HistoryDateFilter;
  onDateChange: (value: HistoryDateFilter) => void;
  /** Payment methods currently selected; empty means no payment narrowing. */
  paymentFilter: string[];
  onTogglePayment: (method: string) => void;
}

/** Search box, status/date selectors and the payment-method chips. */
export function HistoryFilters({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  dateFilter,
  onDateChange,
  paymentFilter,
  onTogglePayment,
}: HistoryFiltersProps) {
  const { t } = useTranslation();

  return (
    <div
      id="history-filters"
      className="bg-card border border-border rounded-card p-3.5 mb-4 shadow-2xs shrink-0 space-y-3"
    >
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="field flex-1 flex items-center gap-2 py-0">
          <Search size={14} className="text-muted-foreground" />
          <input
            id="history-search-input"
            type="text"
            aria-label={t('history.searchReceipts')}
            placeholder={t('history.searchReceipts')}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="flex-1 bg-transparent border-none focus:outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div className="flex gap-2">
          <select
            id="history-status-select"
            aria-label={t('history.status')}
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value as HistoryStatusFilter)}
            className="field cursor-pointer"
          >
            <option value="all">{t('history.allStatuses')}</option>
            <option value="completed">{t('history.paidCompleted')}</option>
            <option value="refunded">{t('history.refundedReturned')}</option>
          </select>

          <div className="flex bg-secondary border border-border p-1 rounded-control shrink-0">
            {(
              [
                { id: 'all', label: t('history.allDates') },
                { id: 'today', label: t('history.today') },
                { id: 'yesterday', label: t('history.yesterday') },
                { id: '7days', label: t('history.last7Days') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => onDateChange(opt.id)}
                className={`px-3 py-1 rounded-control text-xs font-medium transition-colors shrink-0 ${
                  dateFilter === opt.id ? 'chosen' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-0.5">
        <div className="flex items-center gap-1.5">
          <Filter size={12} className="text-muted-foreground" />
          <span className="label">{t('history.paymentFilter')}</span>
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {PAYMENT_METHODS.map((method) => (
            <button
              key={method}
              onClick={() => onTogglePayment(method)}
              className={`px-2.5 py-1 rounded-control text-xs font-medium transition-colors border flex items-center gap-1.5 ${
                paymentFilter.includes(method)
                  ? 'chosen'
                  : 'bg-card border-border text-muted-foreground hover:text-foreground hover:bg-secondary'
              }`}
            >
              <PaymentIcon method={method} />{' '}
              <span className="text-xs">{t(paymentLabelKey(method))}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
