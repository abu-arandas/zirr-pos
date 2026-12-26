import { Package } from 'lucide-react';
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import { ChartTooltip } from './ChartTooltip';
import {
  barCategoryAxis,
  barValueAxis,
  horizontalBarGrid,
  horizontalBarMargin,
} from './chartPresets';
import { EmptyState } from '../shared/EmptyState';

export interface TopProductRow {
  name: string;
  quantity: number;
}

export interface TopProductsChartProps {
  data: TopProductRow[];
  currency: string;
}

/** Units sold per product over the range, best first. */
export function TopProductsChart({ data, currency }: TopProductsChartProps) {
  const { t } = useTranslation();

  return (
    <div className="bg-card border border-border rounded-card p-6 shadow-2xs lg:col-span-2">
      <div className="mb-6">
        <h3 className="section-title">{t('dashboard.bestSellers')}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t('dashboard.topMenu')}</p>
      </div>
      <div className="h-64 w-full">
        {data.length === 0 ? (
          <EmptyState icon={Package} text={t('dashboard.noSales')} className="h-full" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={horizontalBarMargin}>
              <CartesianGrid {...horizontalBarGrid} strokeDasharray="3 3" opacity={0.5} />
              <XAxis {...barValueAxis} stroke="var(--muted-foreground)" />
              <YAxis {...barCategoryAxis} stroke="var(--muted-foreground)" width={120} />
              <Tooltip
                isAnimationActive={false}
                content={<ChartTooltip currency={currency} valueType="number" />}
                cursor={{ fill: 'var(--secondary)', opacity: 0.5 }}
              />
              <Bar isAnimationActive={false} dataKey="quantity" radius={[0, 6, 6, 0]} barSize={20}>
                {data.map((_entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={
                      index === 0
                        ? 'var(--primary)'
                        : 'color-mix(in srgb, var(--primary) 45%, var(--card))'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
