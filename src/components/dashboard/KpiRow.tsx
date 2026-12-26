import type { ReactNode } from 'react';
import { ArrowUpRight, Banknote, Inbox, Receipt, ShoppingBag } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { DashboardKpis } from '../../lib/dashboardMetrics';
import { showTime } from '../../lib/formatDate';
import { useMoney } from '../../lib/useMoney';

interface KpiCardProps {
  id: string;
  label: string;
  icon: ReactNode;
  /** The headline figure, already formatted. */
  value: string;
  /** Badges and context under the figure. */
  footer: ReactNode;
  delay: number;
}

/** One headline figure on the dashboard: its label, value and trailing note. */
function KpiCard({ id, label, icon, value, footer, delay }: KpiCardProps) {
  return (
    <motion.div
      id={id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="@container bg-card border border-border rounded-card p-4 shadow-2xs"
    >
      <div className="flex justify-between items-center gap-2 text-muted-foreground">
        <span className="label">{label}</span>
        {icon}
      </div>
      {/* Sized by the card, all four alike: JOD 123,456.500 still fits on a small till. */}
      <p className="num text-xl @[13rem]:text-2xl @[17rem]:text-3xl font-semibold my-1.5 whitespace-nowrap">
        {value}
      </p>
      <div className="min-h-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {footer}
      </div>
    </motion.div>
  );
}

/** The open drawer: the cash that should be in it, and since when it has been open. */
export interface DrawerNow {
  cash: number;
  openedAt: string;
}

export interface KpiRowProps {
  kpis: DashboardKpis;
  /** Null while no shift is open. */
  drawer: DrawerNow | null;
  currency: string;
}

/**
 * What an owner asks first: today's sales, how many, how much each, and the
 * cash in the drawer. Profit, discounts and stock follow in one quiet line.
 */
export function KpiRow({ kpis, drawer, currency }: KpiRowProps) {
  const { amount } = useMoney();
  const { t } = useTranslation();
  const money = (value: number) => `${currency}${amount(value)}`;
  const margin =
    kpis.revenueToday > 0 ? ((kpis.profitToday / kpis.revenueToday) * 100).toFixed(0) : 0;
  const average = t('dashboard.vsAvg', { amount: money(kpis.avgDailyRevenue) });

  return (
    <div id="kpi-row" className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          id="kpi-sales"
          label={t('dashboard.todaysRevenue')}
          icon={<Banknote size={16} />}
          value={money(kpis.revenueToday)}
          delay={0.05}
          footer={
            // Only good news gets a colour: until the evening every day is below an ordinary one.
            kpis.revenueToday > kpis.avgDailyRevenue ? (
              <>
                <span className="badge badge-good">
                  <ArrowUpRight size={13} /> {t('dashboard.aboveAvg')}
                </span>
                {average}
              </>
            ) : (
              average
            )
          }
        />
        <KpiCard
          id="kpi-count"
          label={t('dashboard.completedSales')}
          icon={<ShoppingBag size={16} />}
          value={`${kpis.ordersToday}`}
          delay={0.1}
          footer={t('dashboard.todaySoFar')}
        />
        <KpiCard
          id="kpi-average"
          label={t('dashboard.aov')}
          icon={<Receipt size={16} />}
          value={money(kpis.aovToday)}
          delay={0.15}
          footer={t('dashboard.perSale')}
        />
        <KpiCard
          id="kpi-drawer"
          label={t('dashboard.drawerCash')}
          icon={<Inbox size={16} />}
          value={drawer ? money(drawer.cash) : '–'}
          delay={0.2}
          footer={
            drawer
              ? t('dashboard.drawerSince', { time: showTime(drawer.openedAt) })
              : t('dashboard.noShift')
          }
        />
      </div>

      <dl
        id="kpi-details"
        className="flex flex-wrap items-center gap-x-6 gap-y-1 bg-card border border-border rounded-card px-4 py-2.5 text-sm"
      >
        <Detail label={t('dashboard.netProfit')}>
          {money(kpis.profitToday)}
          <span className="ms-2 font-normal text-muted-foreground">
            {t('dashboard.margin')} {margin}%
          </span>
        </Detail>
        {/* Profit is what is left after these came off. A thin day looks the same whether it was quiet or
            busy and discounted to nothing; these two tell them apart. */}
        {kpis.discountsToday > 0 && (
          <Detail label={t('dashboard.discounted')}>{money(kpis.discountsToday)}</Detail>
        )}
        {kpis.returnedToday > 0 && (
          <Detail label={t('dashboard.returned')}>{money(kpis.returnedToday)}</Detail>
        )}
        <Detail label={t('dashboard.stockWarnings')}>
          {kpis.lowStockItems + kpis.outOfStockItems === 0 ? (
            <span className="badge badge-good">{t('dashboard.allGood')}</span>
          ) : (
            <span className="flex flex-wrap gap-1.5">
              {kpis.lowStockItems > 0 && (
                <span className="badge badge-warn">
                  {t('dashboard.runningLow', { count: kpis.lowStockItems })}
                </span>
              )}
              {kpis.outOfStockItems > 0 && (
                <span className="badge badge-bad">
                  {t('dashboard.outOfStock', { count: kpis.outOfStockItems })}
                </span>
              )}
            </span>
          )}
        </Detail>
      </dl>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 min-h-7">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="num font-semibold">{children}</dd>
    </div>
  );
}
