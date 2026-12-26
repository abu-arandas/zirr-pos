import type { SupabaseClient } from '@supabase/supabase-js';

/** `unknown` means nobody could tell: the network, typically. */
export type CloudAccess = 'yes' | 'no' | 'unknown';

/** A row is there, none is shown, the table is not for this caller (or does not exist), or no answer came. */
type Glimpse = 'row' | 'nothing' | 'closed' | 'unknown';

/** Postgres and PostgREST for "permission denied" and "no such table". */
const CLOSED_CODES = new Set(['42501', '42P01', 'PGRST205']);

async function glimpse(
  client: SupabaseClient,
  table: string,
  scope?: { column: string; value: string },
): Promise<Glimpse> {
  let query = client.from(table).select('id').limit(1);
  if (scope) query = query.eq(scope.column, scope.value);
  const { data, error } = await query;
  if (error) return CLOSED_CODES.has(error.code) ? 'closed' : 'unknown';
  return data && data.length > 0 ? 'row' : 'nothing';
}

/**
 * Whether the cloud still lets this till see its store.
 *
 * Row-level security does not refuse a read, it answers with no rows. A till whose subscription ended, whose
 * account was taken off the store, or whose Store ID has a typo therefore gets the same reply as one whose shop
 * was emptied on purpose, and a pull that believes it deletes the shop from the till. So before anything local is
 * removed the till asks to be shown one row of the store. Its staff come first: linking uploads the till's own, so
 * they are always there. The rest is for a store opened a moment ago, and for a project of one's own that keeps
 * its staff list from tills that do not sign in.
 */
export async function confirmAccess(
  client: SupabaseClient,
  storeId?: string,
): Promise<CloudAccess> {
  const inStore = storeId ? { column: 'store_id', value: storeId } : undefined;
  try {
    const staff = await glimpse(client, 'user_accounts_public', inStore);
    if (staff === 'row') return 'yes';
    if (staff === 'unknown') return 'unknown';

    const rest = await Promise.all([
      ...(storeId ? [glimpse(client, 'stores', { column: 'id', value: storeId })] : []),
      ...['products', 'categories', 'customers', 'transactions'].map((table) =>
        glimpse(client, table, inStore),
      ),
    ]);
    if (rest.includes('row')) return 'yes';
    return rest.includes('unknown') ? 'unknown' : 'no';
  } catch (err) {
    console.warn('Could not check this terminal\u2019s access:', err);
    return 'unknown';
  }
}
