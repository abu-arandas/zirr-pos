import { getSupabaseClient, signInDevice } from './client';
import { ZIRR_CLOUD, newStoreId } from './zirrCloud';

export type StartShopResult =
  { ok: true; storeId: string } | { ok: false; reason: 'signin' | 'taken' | 'failed' };

/**
 * Opens a shop on Zirr Cloud: a Zirr company with Zirr POS, its first store,
 * and the signed-in account as the organization's super-admin, in one call to
 * `pos.start` (supabase/zirr/bridge.sql). Returns the new store's id for the
 * terminal to sync as.
 */
export async function startZirrShop(input: {
  authEmail: string;
  authPassword: string;
  company: string;
  storeName: string;
}): Promise<StartShopResult> {
  const client = getSupabaseClient(ZIRR_CLOUD.url, ZIRR_CLOUD.anonKey);
  if (!client) return { ok: false, reason: 'failed' };
  const signedIn = await signInDevice(client, input.authEmail.trim(), input.authPassword);
  if (!signedIn || !input.authEmail.trim() || !input.authPassword) {
    return { ok: false, reason: 'signin' };
  }

  const storeId = newStoreId(input.storeName);
  const { error } = await client.rpc('start', {
    p_company: input.company.trim(),
    p_store_id: storeId,
    p_store_name: input.storeName.trim(),
  });
  if (error) {
    console.warn('Starting the shop on Zirr Cloud failed:', error.message);
    return { ok: false, reason: error.code === '23505' ? 'taken' : 'failed' };
  }
  return { ok: true, storeId };
}
