import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomerBook } from '../../lib/customerStats';
import { shortDate } from '../../lib/formatDate';
import { useMoney } from '../../lib/useMoney';
import type { Customer } from '../../types';

export interface CustomersGlanceProps {
  customers: Customer[];
  book: CustomerBook;
  currency: string;
  /** What one point is worth off a sale; nothing where the shop gives no points. */
  pointValue: number;
  onOpen: (customerId: string) => void;
}

/** How many names each list shows. */
const NAMES = 4;

/** What the side of the Customers page says before anyone is picked: who buys most, and who stopped coming. */
export function CustomersGlance({
  customers,
  book,
  currency,
  pointValue,
  onOpen,
}: CustomersGlanceProps) {
  const { amount } = useMoney();
  const { t } = useTranslation();
  const money = (value: number) => `${currency}${amount(value)}`;
  const points = customers.reduce((sum, customer) => sum + customer.points, 0);
  const best = book.best.slice(0, NAMES);
  const away = book.away.slice(0, NAMES);

  return (
    <div id="customers-glance" className="h-full flex flex-col overflow-y-auto p-4 gap-5">
      <h3 className="section-title">{t('customers.glance')}</h3>
      <dl className="grid grid-cols-2 gap-2">
        <Figure label={t('customers.inTheBook')}>{customers.length}</Figure>
        <Figure label={t('customers.cameThisMonth')}>{book.recent}</Figure>
        {pointValue > 0 && points > 0 && (
          <div className="col-span-2">
            <Figure label={t('customers.pointsToSpend')}>
              {points}
              <span className="ms-2 text-sm font-normal text-muted-foreground">
                {t('customers.worth', { amount: money(points * pointValue) })}
              </span>
            </Figure>
          </div>
        )}
      </dl>

      {best.length > 0 && (
        <NameList title={t('customers.bestCustomers')}>
          {best.map(({ customer, totalSpent }) => (
            <Name key={customer.id} name={customer.name} onClick={() => onOpen(customer.id)}>
              {money(totalSpent)}
            </Name>
          ))}
        </NameList>
      )}
      {away.length > 0 && (
        <NameList title={t('customers.notSeen')}>
          {away.map(({ customer, lastVisit }) => (
            <Name key={customer.id} name={customer.name} onClick={() => onOpen(customer.id)}>
              {shortDate(lastVisit)}
            </Name>
          ))}
        </NameList>
      )}
      <p className="mt-auto text-xs text-muted-foreground">{t('customers.selectClientCard')}</p>
    </div>
  );
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-secondary/40 border border-border rounded-control p-3">
      <dt className="label">{label}</dt>
      <dd className="num mt-0.5 text-xl font-semibold">{children}</dd>
    </div>
  );
}

function NameList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="section-title mb-1">{title}</h4>
      <ul className="divide-y divide-border border-y border-border">{children}</ul>
    </section>
  );
}

function Name({
  name,
  onClick,
  children,
}: {
  name: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="glance-name w-full px-1 flex items-center justify-between gap-3 text-sm text-start hover:bg-secondary/40"
      >
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className="num shrink-0 text-muted-foreground">{children}</span>
      </button>
    </li>
  );
}
