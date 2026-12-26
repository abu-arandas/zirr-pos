import { Layers, Truck, User } from 'lucide-react';
import type { TFunction } from 'i18next';
import type { StockAdjustment } from '../../types';
import { showDateTime } from '../../lib/formatDate';
import { EmptyState } from '../shared/EmptyState';

export interface InventoryStockLogTabProps {
  t: TFunction;
  adjustments: StockAdjustment[];
  /** Left out while there is nothing to receive stock of. */
  onReceiveStock?(): void;
}

/**
 * Inventory's stock-log tab: every stock adjustment in order, with its
 * reason, the resulting level, and who made it. The audit trail behind any
 * stock figure elsewhere in the app.
 */
export function InventoryStockLogTab({
  t,
  adjustments,
  onReceiveStock,
}: InventoryStockLogTabProps) {
  return (
    <div className="flex-1 border border-border rounded-card bg-card shadow-2xs overflow-hidden flex flex-col">
      <div className="flex-1 overflow-y-auto">
        <table className="w-full text-start border-collapse">
          <thead>
            <tr className="label bg-muted/50 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
              <th className="py-3 px-4 text-start">{t('inventory.logWhen')}</th>
              <th className="py-3 px-4 text-start">{t('inventory.productDetails')}</th>
              <th className="py-3 px-4 text-center">{t('inventory.logReason')}</th>
              <th className="py-3 px-4 text-end">{t('inventory.logChange')}</th>
              <th className="py-3 px-4 text-end">{t('inventory.stock')}</th>
              <th className="py-3 px-4 text-start">{t('inventory.logBy')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 text-sm text-foreground">
            {adjustments.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    icon={Layers}
                    text={t('inventory.noAdjustments')}
                    action={
                      onReceiveStock && {
                        label: t('inventory.receiveStock'),
                        onClick: onReceiveStock,
                      }
                    }
                  />
                </td>
              </tr>
            ) : (
              adjustments.map((a) => (
                <tr key={a.id} className="hover:bg-muted/40 transition-colors">
                  <td className="py-3 px-4 text-xs text-muted-foreground whitespace-nowrap">
                    {showDateTime(a.createdAt)}
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-medium text-foreground block text-sm">
                      {a.variantName ? `${a.productName} — ${a.variantName}` : a.productName}
                    </span>
                    {a.supplierName && (
                      <span className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                        <Truck size={12} /> {a.supplierName}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`badge ${
                        a.reason === 'received'
                          ? 'badge-good'
                          : a.reason === 'waste'
                            ? 'badge-bad'
                            : a.reason === 'correction'
                              ? 'badge-warn'
                              : ''
                      }`}
                    >
                      {t(`inventory.reason_${a.reason}`, a.reason)}
                    </span>
                  </td>
                  <td
                    className={`py-3 px-4 text-end font-semibold text-sm ${a.delta >= 0 ? 'text-good' : 'text-bad'}`}
                  >
                    {a.delta >= 0 ? '+' : ''}
                    {a.delta}
                  </td>
                  <td className="py-3 px-4 text-end font-medium text-muted-foreground text-sm">
                    {a.newStock}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground text-xs">
                    <div className="flex items-center gap-1.5">
                      <User size={12} className="text-muted-foreground/70" />
                      {a.operatorName || '—'}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
