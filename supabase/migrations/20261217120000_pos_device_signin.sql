-- Live update for the shared Zirr project: adds what supabase/functions/pos-device-signin needs to a database that
-- already ran 20261129200000_pos.sql. A fresh database gets all of this from 20261129200000_pos.sql (generated from
-- supabase/zirr/bridge.sql, section 10), so here every step is a no-op.

-- Till sign-in (supabase/functions/pos-device-signin). Once the shared project's CAPTCHA protection is on, every
--     password sign-in needs a Cloudflare Turnstile token, which a till signing itself in has no person to give, and
--     the Windows app runs from a file where the box cannot load. The function signs tills in with the service role
--     instead, which Supabase does not ask for a token: only accounts that use POS, and only a few failed tries per
--     account and per address. Nothing here is reachable from the API; only the function's service role calls it.
CREATE TABLE IF NOT EXISTS pos.device_signin_failures (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_signin_failures_email_idx ON pos.device_signin_failures (email, at);
CREATE INDEX IF NOT EXISTS device_signin_failures_ip_idx ON pos.device_signin_failures (ip, at);
ALTER TABLE pos.device_signin_failures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pos.device_signin_failures FROM PUBLIC, anon, authenticated;

-- 'ok' when [p_email] may sign in now: an account that uses POS (a POS membership, or the owner or an admin of a
-- company with Zirr POS) with fewer than 5 failed tries in 15 minutes, from an address with fewer than 20.
-- 'wait' past those limits; 'refused' for any other account, which also counts as a failed try.
CREATE OR REPLACE FUNCTION pos.device_signin_check(p_email TEXT, p_ip TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_email TEXT := lower(btrim(p_email));
BEGIN
  DELETE FROM pos.device_signin_failures WHERE at < now() - interval '1 day';
  IF (SELECT count(*) FROM pos.device_signin_failures f
      WHERE f.email = v_email AND f.at > now() - interval '15 minutes') >= 5
     OR (SELECT count(*) FROM pos.device_signin_failures f
         WHERE f.ip = p_ip AND f.at > now() - interval '15 minutes') >= 20 THEN
    RETURN 'wait';
  END IF;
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
    INSERT INTO pos.device_signin_failures (email, ip) VALUES (v_email, p_ip);
    RETURN 'refused';
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION pos.device_signin_check(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pos.device_signin_check(TEXT, TEXT) TO service_role;

-- Records a wrong password, so device_signin_check slows the next tries down.
CREATE OR REPLACE FUNCTION pos.device_signin_failed(p_email TEXT, p_ip TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO pos.device_signin_failures (email, ip) VALUES (lower(btrim(p_email)), p_ip);
$$;
REVOKE ALL ON FUNCTION pos.device_signin_failed(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pos.device_signin_failed(TEXT, TEXT) TO service_role;

INSERT INTO zirr.migrations (product, version, name)
VALUES ('pos', '20261217120000', '20261217120000_pos_device_signin.sql')
ON CONFLICT DO NOTHING;
