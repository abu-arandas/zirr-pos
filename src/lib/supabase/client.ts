import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { schemaFor } from './zirrCloud';

let supabaseInstance: SupabaseClient | null = null;
let currentUrl = '';
let currentKey = '';
// Email the current client instance is signed in as ('' = anonymous).
let authedEmail = '';

/**
 * Lazy initialization of Supabase client to avoid crashes on bad keys
 */
export function getSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  if (!url || !anonKey) {
    supabaseInstance = null;
    return null;
  }

  if (supabaseInstance && currentUrl === url && currentKey === anonKey) {
    return supabaseInstance;
  }

  try {
    currentUrl = url;
    currentKey = anonKey;
    authedEmail = ''; // new client starts anonymous
    // Zirr Cloud keeps POS in its own schema; a self-hosted project uses public.
    supabaseInstance = createClient(url, anonKey, {
      auth: {
        persistSession: false,
      },
      db: { schema: schemaFor(url) },
      // The rest of the app is written against the default client type; the schema only changes which tables
      // the same names resolve to.
    }) as unknown as SupabaseClient;
    return supabaseInstance;
  } catch (error) {
    console.error('Failed to initialize Supabase client:', error);
    supabaseInstance = null;
    return null;
  }
}

// Set once the project refused a password sign-in for want of a CAPTCHA token: from then on this terminal signs in
// through the server (signInThroughServer) without trying the password grant first.
let captchaOn = false;

/** The till sign-in function's answer (supabase/functions/pos-device-signin). */
interface ServerSession {
  access_token?: unknown;
  refresh_token?: unknown;
}

/**
 * Signs a till in through Zirr Cloud's `pos-device-signin` function, for a project whose CAPTCHA protection is on:
 * the function signs POS accounts in with the service role, which Supabase asks for no token, and the client then
 * holds that session and renews it like any other (a refresh needs no token either).
 */
async function signInThroughServer(
  client: SupabaseClient,
  email: string,
  password: string,
): Promise<boolean> {
  const { data, error } = await client.functions.invoke<ServerSession>('pos-device-signin', {
    body: { email, password },
  });
  if (error || typeof data?.access_token !== 'string' || typeof data.refresh_token !== 'string') {
    console.warn(
      'Supabase device sign-in through the server failed:',
      error?.message ?? 'no session',
    );
    return false;
  }
  const { error: held } = await client.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });
  if (held) {
    console.warn('Supabase device session could not be used:', held.message);
    return false;
  }
  return true;
}

/**
 * Signs the client in with a Supabase Auth "device" account so it operates as an
 * authenticated role (required when RLS is enabled). No-op when no credentials
 * are configured — the client stays anonymous exactly as before.
 *
 * The cached email is a hint, not proof: it records who we signed in as, never
 * whether that session is still good. Nothing clears it when a session expires,
 * the account is signed out, or the password changes, so on its own it would
 * keep reporting success while every RLS-protected request failed. supabase-js
 * refreshes the token on its own and usually makes the cache honest — but this
 * is an offline-first POS, and a terminal offline long enough for refresh to
 * fail is exactly the case that matters. So the session is confirmed with the
 * client before the cache is trusted.
 *
 * getSession() is not purely local: it reads the stored session, and if that
 * session is at or near expiry it awaits a token refresh (auth-js
 * __loadSession -> _callRefreshToken). So the hot path — a live session — costs
 * a storage read and nothing more, and the network only comes into it exactly
 * when the old code would have returned a false success. That refresh is also
 * the cheaper of the two ways out: it succeeds without ever reaching
 * signInWithPassword, and only a failed refresh falls through to a full
 * password sign-in.
 *
 * Once the shared project's CAPTCHA protection is on, a password sign-in without a Turnstile token comes back
 * `captcha_failed`; the terminal then signs in through the server instead (signInThroughServer), and keeps doing so.
 */
export async function signInDevice(
  client: SupabaseClient,
  email: string,
  password: string,
): Promise<boolean> {
  if (!email || !password) return true; // anonymous mode
  try {
    if (authedEmail === email) {
      const { data } = await client.auth.getSession();
      if (data?.session) return true; // still signed in on this client
      authedEmail = ''; // expired or signed out — re-authenticate below
    }
    if (!captchaOn) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (!error) {
        authedEmail = email;
        return true;
      }
      if (error.code !== 'captcha_failed') {
        console.warn('Supabase device sign-in failed:', error.message);
        authedEmail = '';
        return false;
      }
      // The project asks every password sign-in for a bot-check token, which a till has nobody to give.
      captchaOn = true;
    }
    if (!(await signInThroughServer(client, email, password))) {
      authedEmail = '';
      return false;
    }
    authedEmail = email;
    return true;
  } catch (err) {
    console.error('Supabase device sign-in error:', err);
    authedEmail = '';
    return false;
  }
}

/**
 * Probes whether a URL/anon-key pair points at a reachable Supabase project.
 *
 * The probe targets `categories`, not `user_accounts_public`: schema.sql
 * REVOKEs that view from `anon`, so a terminal running without a device account
 * (the "anonymous mode" signInDevice explicitly allows) got a hard permission
 * error and was told its credentials were wrong. `categories` is only
 * RLS-filtered, so an unauthorised caller gets an empty result rather than an
 * error — which still distinguishes a bad URL/key (network or 401) from a
 * working project.
 */
export async function testSupabaseConnection(url: string, anonKey: string): Promise<boolean> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) return false;

  try {
    const { error } = await client.from('categories').select('id').limit(1);
    if (error) {
      console.warn('Supabase test table fetch failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Supabase test connect error:', err);
    return false;
  }
}
