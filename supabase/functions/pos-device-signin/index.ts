// Signs a Zirr POS till in to Zirr Cloud without a CAPTCHA token.
//
// Every Zirr product shares one Supabase login, and once its CAPTCHA protection is on, a password sign-in needs a
// Cloudflare Turnstile token. A till signs itself in with its device account in the background, with nobody at the
// screen, and the Windows app runs from a file where the box cannot load. So the app calls this function instead
// (src/lib/supabase/client.ts, signInDevice), which signs in with the service role: Supabase does not ask the service
// role for a token. To keep this from becoming a way around the bot check, it only signs in accounts that use POS,
// and every try is written down under a lock on its account before its password is checked, so an account gets 5 tries
// and an address 20 in 15 minutes, however many are sent at once (pos.device_signin_begin, supabase/zirr/bridge.sql
// section 10). A try that signs in is struck off again (pos.device_signin_passed).
//
// Deploy: supabase functions deploy pos-device-signin --no-verify-jwt
// It needs nothing beyond the SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY every function is given.
//
// POST { email, password } -> 200 { access_token, refresh_token }, 401 { error: 'invalid' } (wrong password, or an
// account this function does not sign in: the same answer, so it tells nobody which accounts exist),
// 429 { error: 'wait' }, 400 { error: 'bad_request' }, 502 { error: 'unavailable' }.

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

// No cookies or credentials ride on these calls, and the Windows app's pages have no web origin, so any origin may ask.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const asService = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

/** Calls one of the pos schema's service-role functions. */
async function rpc(name: string, args: Record<string, string | number>): Promise<unknown> {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { ...asService, 'Content-Profile': 'pos' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  return res.status === 204 ? null : await res.json();
}

/**
 * The caller's address, from the headers Supabase's edge sets itself. X-Forwarded-For is not used: its first entry is
 * whatever the caller sent. With neither header the address is 'unknown', and only the per-account limit applies.
 */
function callerIp(req: Request): string {
  for (const name of ['cf-connecting-ip', 'x-real-ip']) {
    const value = (req.headers.get(name) ?? '').trim();
    if (value && value.length <= 64 && !value.includes(',')) return value;
  }
  return 'unknown';
}

/** The body's email and password, or null when they are not plausible. */
function credentials(body: unknown): { email: string; password: string } | null {
  if (typeof body !== 'object' || body === null) return null;
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const trimmed = email.trim();
  if (trimmed.length < 3 || trimmed.length > 254 || !trimmed.includes('@')) return null;
  if (password.length < 1 || password.length > 200) return null;
  return { email: trimmed, password };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'bad_request' });
  if (!url || !serviceKey) return reply(502, { error: 'unavailable' });

  let given: { email: string; password: string } | null;
  try {
    given = credentials(await req.json());
  } catch {
    given = null;
  }
  if (!given) return reply(400, { error: 'bad_request' });
  const ip = callerIp(req);

  try {
    const begun = (await rpc('device_signin_begin', { p_email: given.email, p_ip: ip })) as {
      verdict?: unknown;
      attempt?: unknown;
    } | null;
    if (begun?.verdict === 'wait') return reply(429, { error: 'wait' });
    if (begun?.verdict !== 'ok' || typeof begun.attempt !== 'number') return reply(401, { error: 'invalid' });

    // The service role's own password grant: Supabase skips its CAPTCHA check for it.
    const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: asService,
      body: JSON.stringify({ email: given.email, password: given.password }),
    });
    // A wrong password needs nothing more: its try is already written down.
    if (res.status === 400 || res.status === 401 || res.status === 422) return reply(401, { error: 'invalid' });
    if (res.status === 429) return reply(429, { error: 'wait' });
    if (!res.ok) return reply(502, { error: 'unavailable' });
    const session = (await res.json()) as { access_token?: unknown; refresh_token?: unknown };
    if (typeof session.access_token !== 'string' || typeof session.refresh_token !== 'string') {
      return reply(502, { error: 'unavailable' });
    }
    await rpc('device_signin_passed', { p_attempt: begun.attempt });
    return reply(200, { access_token: session.access_token, refresh_token: session.refresh_token });
  } catch (err) {
    console.error('pos-device-signin:', err instanceof Error ? err.message : err);
    return reply(502, { error: 'unavailable' });
  }
});
