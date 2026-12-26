import type { ReactNode } from 'react';
import {
  DollarSign,
  Percent,
  ShoppingBag,
  Package,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { DashboardKpis } from '../../lib/dashboardMetrics';

import { useMoney } from '../../lib/useMoney';
interface KpiCardProps {
  label: string;
  icon: ReactNode;
  /** The headline figure, already formatted. */
  value: string;
  /** Badges and context under the figure. */
  footer: ReactNode;
  delay: number;
}

/**
 * One headline figure on the dashboard: its label, value and trailing note.
 */
function KpiCard({ label, icon, value, footer, delay }: KpiCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="bg-card border border-border rounded-card p-5 shadow-2xs flex flex-col justify-between relative transition-colors"
    >
      <div className="flex justify-between items-start mb-3">
        <span className="label">{label}</span>
        <div className="size-8 rounded-control bg-secondary border border-border flex items-center justify-center text-foreground shrink-0">
          {icon}
        </div>
      </div>
      <div>
        <p className="num text-2xl font-semibold mb-1.5 whitespace-nowrap">{value}</p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium">
          {footer}
        </div>
      </div>
    </motion.div>
  );
}

export interface KpiRowProps {
  kpis: DashboardKpis;
  currency: string;
}

/** The four headline figures: revenue, profit, orders and stock warnings. */
export function KpiRow({ kpis, currency }: KpiRowProps) {
  const { amount: fmtAmount } = useMoney();

  const { t } = useTranslation();
  const margin =
    kpis.revenueToday > 0 ? ((kpis.profitToday / kpis.revenueToday) * 100).toFixed(0) : 0;

  return (
    <div id="kpi-row" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard
        label={t('dashboard.todaysRevenue')}
        icon={<DollarSign size={16} />}
        value={`${currency}${fmtAmount(kpis.revenueToday)}`}
        delay={0.05}
        footer={
          <>
            {kpis.revenueToday >= kpis.avgDailyRevenue ? (
              <span className="badge badge-good">
                <ArrowUpRight size={13} className="me-0.5" /> {t('dashboard.aboveAvg')}
              </span>
            ) : (
              <span className="badge badge-bad">
                <ArrowDownRight size={13} className="me-0.5" /> {t('dashboard.belowAvg')}
              </span>
            )}
            <span className="text-muted-foreground text-xs whitespace-nowrap">
              {t('dashboard.vsAvg', {
                amount: `${currency}${fmtAmount(kpis.avgDailyRevenue)}`,
              })}
            </span>
            {/* Revenue is already net of this, so without it a day that took
                a large return is indistinguishable from a quiet one. */}
            {kpis.returnedToday > 0 && (
              <span className="badge badge-bad">
                {t('dashboard.returned', {
                  amount: `${currency}${fmtAmount(kpis.returnedToday)}`,
                })}
              </span>
            )}
          </>
        }
      />

      <KpiCard
        label={t('dashboard.netProfit')}
        icon={<Percent size={16} />}
        value={`${currency}${fmtAmount(kpis.profitToday)}`}
        delay={0.1}
        footer={
          <>
            <span className="badge badge-primary">
              {t('dashboard.margin').replace(':', '')} {margin}%
            </span>
            <span className="text-muted-foreground text-xs">{t('dashboard.exclTax')}</span>
            {/* The margin above is AFTER these came off. A thin day looks the
                same whether it was quiet or busy and discounted to nothing;
                this is the figure that tells the two apart. */}
            {kpis.discountsToday > 0 && (
              <span className="badge badge-warn">
                {t('dashboard.discounted', {
                  amount: `${currency}${fmtAmount(kpis.discountsToday)}`,
                })}
              </span>
            )}
          </>
        }
      />

      <KpiCard
        label={t('dashboard.completedSales')}
        icon={<ShoppingBag size={16} />}
        value={`${kpis.ordersToday}`}
        delay={0.15}
        footer={
          <span className="badge">
            {currency}
            {fmtAmount(kpis.aovToday)} {t('dashboard.aov')}
          </span>
        }
      />

      <KpiCard
        label={t('dashboard.stockWarnings')}
        icon={<Package size={16} />}
        value={`${kpis.lowStockItems}`}
        delay={0.2}
        footer={
          kpis.lowStockItems > 0 ? (
            <span className="badge badge-warn">
              <AlertTriangle size={11} /> {t('dashboard.actionNeeded')}
            </span>
          ) : (
            <span className="badge badge-good">
              <span className="dot" /> {t('dashboard.allGood')}
            </span>
          )
        }
      />
    </div>
  );
}
