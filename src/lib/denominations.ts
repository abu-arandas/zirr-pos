// The notes and coins a drawer is counted by. Pure, so the money checks can run it.
import type { CurrencySource } from './money';
import { roundMoney } from './money';

export interface Denominations {
  notes: readonly number[];
  coins: readonly number[];
}

/**
 * What is in everyday use, largest first, by ISO 4217 code. A currency that is not here is counted as one amount,
 * as before, and so is anything a shop has that its list does not: the count always has a line for the rest.
 */
const BY_CODE: Record<string, Denominations> = {
  JOD: { notes: [50, 20, 10, 5, 1], coins: [0.5, 0.25, 0.1, 0.05] },
  AED: { notes: [1000, 500, 200, 100, 50, 20, 10, 5], coins: [1, 0.5, 0.25] },
  SAR: { notes: [500, 200, 100, 50, 20, 10, 5], coins: [2, 1, 0.5, 0.25, 0.1, 0.05] },
  KWD: { notes: [20, 10, 5, 1, 0.5, 0.25], coins: [0.1, 0.05, 0.02, 0.01, 0.005] },
  BHD: { notes: [20, 10, 5, 1, 0.5], coins: [0.1, 0.05, 0.025, 0.01, 0.005] },
  OMR: { notes: [50, 20, 10, 5, 1, 0.5, 0.1], coins: [0.05, 0.025, 0.01, 0.005] },
  QAR: { notes: [500, 200, 100, 50, 10, 5, 1], coins: [0.5, 0.25] },
  EGP: { notes: [200, 100, 50, 20, 10, 5], coins: [1, 0.5, 0.25] },
  IQD: { notes: [50000, 25000, 10000, 5000, 1000, 500, 250], coins: [] },
  ILS: { notes: [200, 100, 50, 20], coins: [10, 5, 2, 1, 0.5, 0.1] },
  USD: { notes: [100, 50, 20, 10, 5, 1], coins: [0.25, 0.1, 0.05, 0.01] },
  EUR: { notes: [200, 100, 50, 20, 10, 5], coins: [2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01] },
  GBP: { notes: [50, 20, 10, 5], coins: [2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01] },
};

/** The notes and coins of the store's currency, or null where the till does not know them. */
export function denominationsFor({ currencyCode, currency }: CurrencySource): Denominations | null {
  for (const candidate of [currencyCode, currency]) {
    const known = BY_CODE[(candidate ?? '').trim().toUpperCase()];
    if (known) return known;
  }
  return null;
}

/** How many of each there are, by value, and whatever is not a note or coin on the list. */
export interface DrawerCount {
  pieces: Record<string, number>;
  other: number;
}

export const EMPTY_COUNT: DrawerCount = { pieces: {}, other: 0 };

/** What the whole count comes to. */
export function countTotal({ pieces, other }: DrawerCount, digits: number): number {
  const sum = Object.entries(pieces).reduce(
    (total, [value, quantity]) => total + roundMoney(Number(value) * quantity, digits),
    other,
  );
  return roundMoney(sum, digits);
}
