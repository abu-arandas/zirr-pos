// Supabase-facing side of the super-admin fleet board (Phase 1). The pure
// shaping/folding lives in ./fleet; this module makes the actual RPC calls and
// runs the terminal heartbeat. Everything is defensive: with sync off, no
// client, or no store scope it no-ops (returns null/[]), so nothing here can
// break a single-store terminal.

import { deviceLoginMissing, getSupabaseClient, signInDevice } from './supabase';
import { useSettingsStore } from '../stores/settingsStore';
import { FleetStoreRow } from './fleet';
import { FleetDailyRow } from './fleetReport';
import { Store, Membership, Role, Product, Category } from '../types';
import { toProductRow } from './supabase/products';

function activeClient() {
  const { supabaseConfig } = useSettingsStore.getState();
  if (!supabaseConfig.enabled || !supabaseConfig.url || !supabaseConfig.anonKey) return null;
  return getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
}

async function withSession() {
  const client = activeClient();
  if (!client) return null;
  const { supabaseConfig } = useSettingsStore.getState();
  if (deviceLoginMissing(supabaseConfig)) return null;
  const signedIn = await signInDevice(
    client,
    supabaseConfig.authEmail || '',
    supabaseConfig.authPassword || '',
  );
  return signedIn ? client : null;
}

/**
 * Marks this terminal's store as "seen" via the store_heartbeat RPC. No-op
 * unless sync is on and a storeId is configured.
 */
export async function sendStoreHeartbeat(): Promise<void> {
  const { storeId } = useSettingsStore.getState();
  if (!storeId) return;
  const client = await withSession();
  if (!client) return;
  try {
    await client.rpc('store_heartbeat', { p_store: storeId });
  } catch (err) {
    console.warn('Store heartbeat failed:', err);
  }
}

/**
 * Returns the org id this device account is a super-admin for, or null. Used to
 * decide whether to reveal the fleet board. RLS lets a user read only their own
 * memberships, so this can't leak other accounts' rows.
 */
export async function fetchSuperadminOrg(): Promise<string | null> {
  const client = await withSession();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('memberships')
      .select('org_id, role, store_id')
      .eq('role', 'superadmin')
      .is('store_id', null)
      .limit(1);
    if (error) {
      // A missing memberships table (multi-store not provisioned) just means
      // "not a super-admin here" — don't surface it as an error.
      return null;
    }
    return data && data.length > 0 ? (data[0].org_id as string) : null;
  } catch {
    return null;
  }
}

/**
 * Pulls the per-store rollup for the fleet board via the fleet_summary RPC.
 * Returns [] on any failure so the board can render an empty state.
 */
export async function fetchFleetSummary(orgId: string, since: Date): Promise<FleetStoreRow[]> {
  const client = await withSession();
  if (!client) return [];
  try {
    const { data, error } = await client.rpc('fleet_summary', {
      p_org: orgId,
      p_since: since.toISOString(),
    });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      storeId: String(r.store_id),
      storeName: String(r.store_name),
      revenue: Number(r.revenue ?? 0),
      orders: Number(r.orders ?? 0),
      lastSeenAt: (r.last_seen_at as string | null) ?? null,
    }));
  } catch (err) {
    console.warn('fleet_summary failed:', err);
    return [];
  }
}

/**
 * Pulls per-store, per-day revenue/order buckets for the consolidated reporting
 * dashboard via the fleet_daily RPC. Returns [] on any failure.
 */
export async function fetchFleetDaily(orgId: string, since: Date): Promise<FleetDailyRow[]> {
  const client = await withSession();
  if (!client) return [];
  try {
    const { data, error } = await client.rpc('fleet_daily', {
      p_org: orgId,
      p_since: since.toISOString(),
    });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      storeId: String(r.store_id),
      storeName: String(r.store_name),
      day: String(r.day),
      revenue: Number(r.revenue ?? 0),
      orders: Number(r.orders ?? 0),
    }));
  } catch (err) {
    console.warn('fleet_daily failed:', err);
    return [];
  }
}

// ── Store & staff management (Phase 3) ───────────────────────────────────────
// All of these are super-admin operations gated by RLS on the backend
// (stores_write / memberships_admin_write = is_superadmin(org)). The client
// guard is convenience; the database is the real boundary. Each no-ops safely
// without a session.

/**
 * Maps one snake_case store row from the cloud onto the Store shape the app
 * uses, filling the defaults a partially populated row leaves out.
 */
function mapStore(r: Record<string, unknown>): Store {
  return {
    id: String(r.id),
    orgId: String(r.org_id),
    name: String(r.name),
    address: (r.address as string | null) ?? undefined,
    timezone: String(r.timezone ?? 'UTC'),
    currency: String(r.currency ?? '$'),
    status: (r.status as Store['status']) ?? 'active',
    lastSeenAt: (r.last_seen_at as string | null) ?? null,
    createdAt: String(r.created_at ?? ''),
  };
}

/**
 * Lists the org's stores, name-ordered. Resolves [] without a session.
 */
export async function listStores(orgId: string): Promise<Store[]> {
  const client = await withSession();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from('stores')
      .select('*')
      .eq('org_id', orgId)
      .order('name');
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapStore);
  } catch (err) {
    console.warn('listStores failed:', err);
    return [];
  }
}

/**
 * Insert-or-update a store. Returns true on success. RLS restricts this to a
 * super-admin of the store's org.
 */
export async function upsertStore(store: Store): Promise<boolean> {
  const client = await withSession();
  if (!client) return false;
  try {
    const { error } = await client.from('stores').upsert(
      {
        id: store.id,
        org_id: store.orgId,
        name: store.name,
        address: store.address ?? null,
        timezone: store.timezone,
        currency: store.currency,
        status: store.status,
      },
      { onConflict: 'id' },
    );
    return !error;
  } catch (err) {
    console.warn('upsertStore failed:', err);
    return false;
  }
}

/**
 * Activates or suspends a store. Returns whether the write succeeded.
 */
export async function setStoreStatus(id: string, status: Store['status']): Promise<boolean> {
  const client = await withSession();
  if (!client) return false;
  try {
    const { error } = await client.from('stores').update({ status }).eq('id', id);
    return !error;
  } catch (err) {
    console.warn('setStoreStatus failed:', err);
    return false;
  }
}

/**
 * Lists every membership in the org — org-wide rows (store_id null) included.
 */
export async function listMemberships(orgId: string): Promise<Membership[]> {
  const client = await withSession();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from('memberships')
      .select('user_id, org_id, store_id, role')
      .eq('org_id', orgId);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      userId: String(r.user_id),
      orgId: String(r.org_id),
      storeId: (r.store_id as string | null) ?? null,
      role: r.role as Role,
    }));
  } catch (err) {
    console.warn('listMemberships failed:', err);
    return [];
  }
}

/**
 * Assign (or re-assign) a user's role at a store. The functional uniqueness
 * index and the authorization check are handled in one database transaction by
 * set_membership; a failed request cannot leave a user without a membership.
 */
export async function setMembership(m: Membership): Promise<boolean> {
  const client = await withSession();
  if (!client) return false;
  try {
    const { error } = await client.rpc('set_membership', {
      p_user_id: m.userId,
      p_org_id: m.orgId,
      p_store_id: m.storeId,
      p_role: m.role,
    });
    return !error;
  } catch (err) {
    console.warn('setMembership failed:', err);
    return false;
  }
}

/**
 * Revokes one membership via the remove_membership RPC. Pass a null storeId
 * to revoke the org-wide row.
 */
export async function removeMembership(
  userId: string,
  orgId: string,
  storeId: string | null,
): Promise<boolean> {
  const client = await withSession();
  if (!client) return false;
  try {
    const { error } = await client.rpc('remove_membership', {
      p_user_id: userId,
      p_org_id: orgId,
      p_store_id: storeId,
    });
    return !error;
  } catch (err) {
    console.warn('removeMembership failed:', err);
    return false;
  }
}

// ── Central catalog push (Phase 4) ───────────────────────────────────────────
// Reads a store's catalog and writes catalog rows into a target store, both as
// a super-admin. Only additive/price writes flow through here (the diff is
// computed by lib/catalogPush); never any deletes.

/**
 * Reads one store's product catalog, for previewing a catalog push.
 */
export async function fetchStoreProducts(storeId: string): Promise<Product[]> {
  const client = await withSession();
  if (!client) return [];
  try {
    const { data, error } = await client.from('products').select('*').eq('store_id', storeId);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      price: Number(r.price ?? 0),
      cost: Number(r.cost ?? 0),
      category: (r.category as string | null) ?? '',
      sku: String(r.sku ?? ''),
      stock: Number(r.stock ?? 0),
      minStock: Number(r.min_stock ?? 0),
      image: String(r.image ?? ''),
    }));
  } catch (err) {
    console.warn('fetchStoreProducts failed:', err);
    return [];
  }
}

/**
 * Reads one store's categories, for previewing a catalog push.
 */
export async function fetchStoreCategories(storeId: string): Promise<Category[]> {
  const client = await withSession();
  if (!client) return [];
  try {
    const { data, error } = await client.from('categories').select('*').eq('store_id', storeId);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      color: String(r.color ?? ''),
    }));
  } catch (err) {
    console.warn('fetchStoreCategories failed:', err);
    return [];
  }
}

/**
 * Applies a catalog to one store: categories first (so the product category FK
 * resolves), then products, both stamped with the target store_id.
 *
 * Goes through the push_store_catalog RPC (see src/db/multi-store-schema.sql)
 * rather than two upserts, so the whole push shares one transaction. That is
 * what makes `false` mean "nothing was written" — as two requests, a product
 * failure left behind categories the caller was never told about. Requires the
 * multi-store migration to have been run.
 */
export async function pushStoreCatalog(
  storeId: string,
  categories: Category[],
  products: Product[],
): Promise<boolean> {
  const client = await withSession();
  if (!client) return false;
  if (categories.length === 0 && products.length === 0) return true;
  try {
    const { error } = await client.rpc('push_store_catalog', {
      p_store_id: storeId,
      p_categories: categories.map((c) => ({ id: c.id, name: c.name, color: c.color })),
      p_products: products.map(toProductRow),
    });
    if (error) {
      console.warn('pushStoreCatalog failed:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('pushStoreCatalog failed:', err);
    return false;
  }
}

// ── Heartbeat loop ──────────────────────────────────────────────────────────
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Starts a ~60s heartbeat (fires once immediately). Safe to call repeatedly.
 */
export function startFleetHeartbeat(intervalMs = 60_000): void {
  stopFleetHeartbeat();
  void sendStoreHeartbeat();
  heartbeatTimer = setInterval(() => void sendStoreHeartbeat(), intervalMs);
}

/**
 * Stops the heartbeat timer. Safe to call when none is running.
 */
export function stopFleetHeartbeat(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}
