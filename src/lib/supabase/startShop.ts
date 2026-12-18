import type { SupabaseClient } from '@supabase/supabase-js';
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
  /** The Turnstile box's answer, from a web build that shows it (src/lib/turnstile.ts). */
  captchaToken?: string;
}): Promise<StartShopResult> {
  const client = getSupabaseClient(ZIRR_CLOUD.url, ZIRR_CLOUD.anonKey);
  if (!client) return { ok: false, reason: 'failed' };
  // A new owner's account has no POS yet, so the till sign-in function would refuse it: with the bot check on, the
  // person proves themselves with the box instead.
  const signedIn = input.captchaToken
    ? await signInWithToken(client, input.authEmail.trim(), input.authPassword, input.captchaToken)
    : await signInDevice(client, input.authEmail.trim(), input.authPassword);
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

/** A person's own sign-in with the Turnstile box's answer, for a project whose CAPTCHA protection is on. */
async function signInWithToken(
  client: SupabaseClient,
  email: string,
  password: string,
  captchaToken: string,
): Promise<boolean> {
  if (!email || !password) return false;
  const { error } = await client.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken },
  });
  if (error) console.warn('Supabase sign-in to start a shop failed:', error.message);
  return !error;
}
