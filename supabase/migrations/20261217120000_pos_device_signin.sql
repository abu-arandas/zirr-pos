-- Live update for the shared Zirr project: adds what supabase/functions/pos-device-signin needs to a database that
-- already ran 20261129200000_pos.sql. A fresh database gets all of this from 20261129200000_pos.sql (generated from
-- supabase/zirr/bridge.sql, section 10), so here every step is a no-op.

-- Till sign-in (supabase/functions/pos-device-signin). Once the shared project's CAPTCHA protection is on, every
--     password sign-in needs a Cloudflare Turnstile token, which a till signing itself in has no person to give, and
--     the Windows app runs from a file where the box cannot load. The function signs tills in with the service role
--     instead, which Supabase does not ask for a token: only accounts that use POS, and only a few tries at a time.
--     Every try is written down before its password is checked, under a lock per account, so tries sent in parallel
--     count too; a try that signs in is struck off. Nothing here is reachable from the API; only the function's
--     service role calls it.
CREATE TABLE IF NOT EXISTS pos.device_signin_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_signin_attempts_email_idx ON pos.device_signin_attempts (email, at);
CREATE INDEX IF NOT EXISTS device_signin_attempts_ip_idx ON pos.device_signin_attempts (ip, at);
ALTER TABLE pos.device_signin_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pos.device_signin_attempts FROM PUBLIC, anon, authenticated;

-- Starts a try for [p_email] from [p_ip] (the caller's address, or 'unknown'). Answers {"verdict": "ok", "attempt": id}
-- for an account that uses POS (a POS membership, or the owner or an admin of a company with Zirr POS) with fewer
-- than 5 open tries in 15 minutes, from an address with fewer than 20; {"verdict": "wait"} past those limits; and
-- {"verdict": "refused"} for any other account. Every answer but "wait" writes the try down first.
CREATE OR REPLACE FUNCTION pos.device_signin_begin(p_email TEXT, p_ip TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_email TEXT := lower(btrim(p_email));
  v_ip TEXT := coalesce(nullif(btrim(p_ip), ''), 'unknown');
  v_attempt BIGINT;
BEGIN
  -- One check at a time per account, so parallel tries cannot all see the count from before any of them.
  PERFORM pg_advisory_xact_lock(hashtextextended('pos.device_signin:' || v_email, 0));
  DELETE FROM pos.device_signin_attempts WHERE at < now() - interval '1 day';
  IF (SELECT count(*) FROM pos.device_signin_attempts a
      WHERE a.email = v_email AND a.at > now() - interval '15 minutes') >= 5
     OR (v_ip <> 'unknown' AND (SELECT count(*) FROM pos.device_signin_attempts a
         WHERE a.ip = v_ip AND a.at > now() - interval '15 minutes') >= 20) THEN
    RETURN jsonb_build_object('verdict', 'wait');
  END IF;
  INSERT INTO pos.device_signin_attempts (email, ip) VALUES (v_email, v_ip) RETURNING id INTO v_attempt;
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE lower(u.email) = v_email
      AND (
        EXISTS (SELECT 1 FROM pos.memberships m WHERE m.user_id = u.id)
        OR EXISTS (
          SELECT 1 FROM zirr.company_members c
          JOIN zirr.company_products p ON p.company_id = c.company_id AND p.product = 'pos'
          WHERE c.user_id = u.id AND c.role IN ('owner', 'admin')
        )
      )
  ) THEN
    RETURN jsonb_build_object('verdict', 'refused');
  END IF;
  RETURN jsonb_build_object('verdict', 'ok', 'attempt', v_attempt);
END;
$$;
REVOKE ALL ON FUNCTION pos.device_signin_begin(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pos.device_signin_begin(TEXT, TEXT) TO service_role;

-- Strikes off a try whose password was right, so a till that signs in often never runs into the limit.
CREATE OR REPLACE FUNCTION pos.device_signin_passed(p_attempt BIGINT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM pos.device_signin_attempts WHERE id = p_attempt;
$$;
REVOKE ALL ON FUNCTION pos.device_signin_passed(BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pos.device_signin_passed(BIGINT) TO service_role;

INSERT INTO zirr.migrations (product, version, name)
VALUES ('pos', '20261217120000', '20261217120000_pos_device_signin.sql')
ON CONFLICT DO NOTHING;
