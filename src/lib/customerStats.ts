// Pure folding for the customer book.
//
// Lived inside Customers.tsx's useMemo bodies, so what a customer is told they
// have spent could only be checked by rendering the screen. DOM-free and
// deterministic, like dashboardMetrics next to it.

import { Customer, SaleTransaction } from '../types';
import { DEFAULT_CURRENCY_DIGITS, roundMoney } from './money';

/**
 * How a customer's history reads on their detail panel.
 */
export interface CustomerStats {
  totalSpent: number;
  averageSpent: number;
  totalVisits: number;
}

/**
 * Lifetime value for one customer, net of refunds.
 *
 * A fully refunded sale is excluded outright rather than contributing zero, so
 * it does not inflate the visit count — a customer who bought once and returned
 * it has not visited twice, and dividing by a phantom visit understates the
 * average basket for everyone who looks at it afterwards.
 */
export function customerStats(
  transactions: SaleTransaction[],
  digits: number = DEFAULT_CURRENCY_DIGITS,
): CustomerStats {
  const counted = transactions.filter((tx) => tx.status === 'completed' || tx.status === 'partial');
  const totalSpent = counted.reduce((sum, tx) => sum + tx.total - (tx.refundedAmount ?? 0), 0);
  const totalVisits = counted.length;

  return {
    totalSpent: roundMoney(totalSpent, digits),
    averageSpent: roundMoney(totalVisits > 0 ? totalSpent / totalVisits : 0, digits),
    totalVisits,
  };
}

/** One customer who has bought, with what they spent in all and when they last came. */
export interface CustomerRecord {
  customer: Customer;
  totalSpent: number;
  lastVisit: string;
}

/** What the sales say about everyone in the book, read once for the whole page. */
export interface CustomerBook {
  /** Only customers with a sale that was not returned in full. */
  byId: Map<string, CustomerRecord>;
  /** The biggest spenders first. */
  best: CustomerRecord[];
  /** Those who have not come for AWAY_DAYS, the biggest spenders first. */
  away: CustomerRecord[];
  /** How many came in the last AWAY_DAYS. */
  recent: number;
}

/** After this many days without a sale a customer counts as someone who stopped coming. */
export const AWAY_DAYS = 30;

export function customerBook(
  customers: Customer[],
  transactions: SaleTransaction[],
  digits: number = DEFAULT_CURRENCY_DIGITS,
  now: number = Date.now(),
): CustomerBook {
  const sales = new Map<string, SaleTransaction[]>();
  for (const tx of transactions) {
    if (!tx.customerId || tx.status === 'refunded') continue;
    const theirs = sales.get(tx.customerId);
    if (theirs) theirs.push(tx);
    else sales.set(tx.customerId, [tx]);
  }

  const byId = new Map<string, CustomerRecord>();
  for (const customer of customers) {
    const theirs = sales.get(customer.id);
    if (!theirs) continue;
    byId.set(customer.id, {
      customer,
      totalSpent: customerStats(theirs, digits).totalSpent,
      lastVisit: theirs.reduce(
        (last, tx) => (Date.parse(tx.date) > Date.parse(last) ? tx.date : last),
        theirs[0].date,
      ),
    });
  }

  const best = [...byId.values()].sort((a, b) => b.totalSpent - a.totalSpent);
  const since = now - AWAY_DAYS * 86_400_000;
  const away = best.filter((record) => Date.parse(record.lastVisit) < since);
  return { byId, best, away, recent: best.length - away.length };
}

/**
 * How the customer list is ordered.
 */
export type CustomerSort = 'name' | 'spent' | 'visit' | 'points' | 'date';

/**
 * Filters the book by a free-text query and orders it.
 *
 * The query matches name, email or phone. Name and email are matched
 * case-insensitively; the phone number is matched literally, because a phone
 * number has no case and lowercasing it only invites the reader to think it
 * might.
 */
export function filterAndSortCustomers(
  customers: Customer[],
  query: string,
  sortBy: CustomerSort,
  book?: CustomerBook,
): Customer[] {
  const needle = query.trim().toLowerCase();
  const matched = needle
    ? customers.filter(
        (customer) =>
          customer.name.toLowerCase().includes(needle) ||
          customer.email.toLowerCase().includes(needle) ||
          customer.phone.includes(query.trim()),
      )
    : [...customers];

  // Sorted on a copy: the array handed in belongs to the store, and sorting in
  // place would mutate persisted state from what is meant to be a read.
  return matched.sort((a, b) => {
    if (sortBy === 'points') return b.points - a.points;
    const [first, second] = [book?.byId.get(a.id), book?.byId.get(b.id)];
    if (sortBy === 'spent') return (second?.totalSpent ?? 0) - (first?.totalSpent ?? 0);
    if (sortBy === 'visit') {
      return Date.parse(second?.lastVisit ?? '1970') - Date.parse(first?.lastVisit ?? '1970');
    }
    if (sortBy === 'date') {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    return a.name.localeCompare(b.name);
  });
}
