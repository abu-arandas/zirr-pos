/**
 * Zirr Cloud: the one Supabase project every Zirr product shares.
 *
 * POS keeps its tables there in the `pos` schema, store-scoped from the start
 * (supabase/migrations/20261129200000_pos.sql). A shop that hosts its own
 * Supabase project keeps using `public`, exactly as before, so the schema is
 * picked from the project URL rather than stored as one more setting to get
 * wrong.
 *
 * The key below is the project's publishable key. It is public by design: it
 * identifies the project and grants nothing, since every table is behind
 * row-level security and a terminal still signs in with its own device account.
 * It is only filled in when the operator picks Zirr Cloud; sync stays off and
 * unconfigured in every build.
 */
export const ZIRR_CLOUD = {
  url: 'https://ufczuhyignnvbrzalaqv.supabase.co',
  anonKey: 'sb_publishable_EhuyjG8Oe65wmxtOF2gdpg_qIa8xkpM',
  schema: 'pos',
} as const;

function sameProject(a: string, b: string): boolean {
  return a.trim().replace(/\/+$/, '').toLowerCase() === b.toLowerCase();
}

/** Whether a configured project URL is Zirr Cloud. */
export function isZirrCloud(url: string): boolean {
  return sameProject(url, ZIRR_CLOUD.url);
}

/** The Postgres schema POS lives in on the project at [url]. */
export function schemaFor(url: string): string {
  return isZirrCloud(url) ? ZIRR_CLOUD.schema : 'public';
}

/** What a terminal still lacks before it can sync through Zirr Cloud, or null when nothing. */
export function zirrCloudGap(cfg: {
  url: string;
  authEmail: string;
  authPassword: string;
  storeId: string;
}): 'device' | 'store' | null {
  if (!isZirrCloud(cfg.url)) return null;
  if (!cfg.authEmail.trim() || !cfg.authPassword) return 'device';
  if (!cfg.storeId.trim()) return 'store';
  return null;
}

/** A store id from a store's name: readable, and unique on the shared project. */
export function newStoreId(storeName: string): string {
  const slug = storeName
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const suffix = (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2))
    .replace(/-/g, '')
    .slice(0, 6);
  return `${slug || 'store'}-${suffix}`;
}
