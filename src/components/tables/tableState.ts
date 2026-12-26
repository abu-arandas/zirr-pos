import type { DiningTable, Tab, TableStatus } from '../../types';

/** The section a table falls into when none was typed. Stored as it is; shown through `tables.mainHall`. */
export const DEFAULT_SECTION = 'Main Hall';

/** A table with the bill it is running up. */
export interface TableWithBill {
  table: DiningTable;
  bill: Tab | undefined;
  total: number;
  /** Whole minutes since the guests sat down, or null while nobody sits there. */
  minutes: number | null;
}

/** How each state looks on the floor: its badge, and the tile's own colour. */
export const TABLE_LOOKS: Record<TableStatus, { badge: string; tile: string }> = {
  available: { badge: 'badge-good', tile: 'border-border bg-card' },
  occupied: { badge: 'badge-primary', tile: 'tinted badge-primary' },
  bill_requested: { badge: 'badge-warn', tile: 'tinted badge-warn border-warn' },
  reserved: { badge: '', tile: 'border-dashed border-muted-foreground/50 bg-card' },
};

/** Minutes a table has been taken. A clock that was set back reads as just now, never as less than nothing. */
export function minutesTaken({ activeSince }: DiningTable, now: number): number | null {
  if (!activeSince) return null;
  const since = new Date(activeSince).getTime();
  return Number.isFinite(since) ? Math.max(0, Math.floor((now - since) / 60_000)) : null;
}
