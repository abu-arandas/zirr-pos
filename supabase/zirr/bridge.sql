-- ============================================================
-- Zirr bridge: ties POS stores to Zirr companies on the shared project.
--
-- Appended after the three src/db scripts by scripts/build_cloud_schema.mjs. On the shared Zirr project every
-- store belongs to a company in `zirr.companies`, and a company only reaches its stores while its Zirr POS
-- subscription is open. A terminal is always store-scoped there: many companies share the database, so the
-- single-store "everyone sees everything" mode never applies.
-- ============================================================

-- 1. An organization IS a Zirr company. org_id stays TEXT so the app is unchanged; the generated column checks it.
ALTER TABLE stores ADD COLUMN IF NOT EXISTS company_id UUID
  GENERATED ALWAYS AS (org_id::uuid) STORED REFERENCES zirr.companies (id) ON DELETE CASCADE;
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS company_id UUID
  GENERATED ALWAYS AS (org_id::uuid) STORED REFERENCES zirr.companies (id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS stores_company_idx ON stores (company_id);
-- Postgres does not index a foreign key for you: deleting a company scanned memberships to find the rows to cascade.
CREATE INDEX IF NOT EXISTS memberships_company_idx ON memberships (company_id);

-- org ids arrive from the client as text; a value that is not a uuid is simply nobody's company.
CREATE OR REPLACE FUNCTION pos.company_of(p_org TEXT)
RETURNS UUID LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
BEGIN
  RETURN p_org::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

-- 2. Super-admin: the company's owner or an admin in Zirr, or an org-wide POS super-admin, while POS is open.
CREATE OR REPLACE FUNCTION pos.is_superadmin(p_org TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pos AS $$
  SELECT zirr.can_use(pos.company_of(p_org), 'pos') AND (
    zirr.is_owner(pos.company_of(p_org), true)
    OR EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.user_id = auth.uid() AND m.org_id = p_org
        AND m.role = 'superadmin' AND m.store_id IS NULL
    )
  );
$$;

-- 3. Store access: the store's company has POS open, the caller belongs to it, and they are a super-admin or a
--    member of that store (or of the whole organization).
CREATE OR REPLACE FUNCTION pos.has_store_access(p_store TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pos AS $$
  SELECT EXISTS (
    SELECT 1 FROM stores s
    WHERE s.id = p_store
      AND zirr.can_use(s.company_id, 'pos')
      AND (
        zirr.is_owner(s.company_id, true)
        OR EXISTS (
          SELECT 1 FROM memberships m
          WHERE m.user_id = auth.uid()
            AND (m.store_id = p_store OR (m.store_id IS NULL AND m.org_id = s.org_id))
        )
      )
  );
$$;

-- 4. Every terminal on the shared project must name its store. The client asks pos_store_count() whether an
--    empty Store ID is a single-store install; here it never is, so the answer is never below two.
CREATE OR REPLACE FUNCTION pos.pos_store_count()
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = pos STABLE AS $$
  SELECT GREATEST(count(*)::INTEGER, 2) FROM stores;
$$;
REVOKE ALL ON FUNCTION pos.pos_store_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pos.pos_store_count() TO authenticated;

-- 5. Staff PIN login needs a signed-in device of that store. Without this, any Zirr user could try PINs
--    against another company's staff.
REVOKE ALL ON FUNCTION pos.verify_login(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pos.verify_login(TEXT, TEXT, TEXT) TO authenticated;

-- 6. A person given a POS membership joins the company as a Zirr member, since every check above starts with
--    zirr.can_use. Owners and admins manage people in Zirr; a POS super-admin may only add them this way.
CREATE OR REPLACE FUNCTION pos.join_company(p_user_id UUID, p_org TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pos AS $$
BEGIN
  IF NOT pos.is_superadmin(p_org) THEN
    RAISE EXCEPTION 'Only the company''s owner, an admin or a POS super-admin can add people'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO zirr.company_members (company_id, user_id, role)
  VALUES (pos.company_of(p_org), p_user_id, 'member')
  ON CONFLICT (company_id, user_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION pos.join_company(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- set_membership runs as its owner so it can reach join_company, which is not granted to the API. That skips the
-- memberships policy, so the body makes the same check.
CREATE OR REPLACE FUNCTION pos.set_membership(
  p_user_id UUID,
  p_org_id TEXT,
  p_store_id TEXT,
  p_role TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pos
AS $$
BEGIN
  IF NOT pos.is_superadmin(p_org_id) THEN
    RAISE EXCEPTION 'Only the company''s owner, an admin or a POS super-admin can change memberships'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_store_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM stores s WHERE s.id = p_store_id AND s.org_id = p_org_id
  ) THEN
    RAISE EXCEPTION 'Store % is not one of this company''s stores', p_store_id
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  DELETE FROM memberships
  WHERE user_id = p_user_id
    AND org_id = p_org_id
    AND store_id IS NOT DISTINCT FROM p_store_id;

  INSERT INTO memberships (user_id, org_id, store_id, role)
  VALUES (p_user_id, p_org_id, p_store_id, p_role);

  PERFORM pos.join_company(p_user_id, p_org_id);
END;
$$;
REVOKE ALL ON FUNCTION pos.set_membership(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pos.set_membership(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 7. The store a membership names must belong to the same organization.
CREATE OR REPLACE FUNCTION pos.membership_store_in_org()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pos AS $$
BEGIN
  IF NEW.store_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM stores s WHERE s.id = NEW.store_id AND s.org_id = NEW.org_id
  ) THEN
    RAISE EXCEPTION 'Store % does not belong to organization %', NEW.store_id, NEW.org_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS memberships_store_in_org ON memberships;
CREATE TRIGGER memberships_store_in_org BEFORE INSERT OR UPDATE ON memberships
  FOR EACH ROW EXECUTE FUNCTION pos.membership_store_in_org();

-- 8. A store never moves to another company.
CREATE OR REPLACE FUNCTION pos.store_keeps_org()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pos AS $$
BEGIN
  IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'A store cannot move to another organization' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS stores_keep_org ON stores;
CREATE TRIGGER stores_keep_org BEFORE UPDATE ON stores
  FOR EACH ROW EXECUTE FUNCTION pos.store_keeps_org();

-- 9. Opening a shop on Zirr Cloud, in one step: a Zirr company with a Zirr POS trial, its first store, and the
--    caller as the organization's super-admin, so the app shows them the fleet board straight away.
CREATE OR REPLACE FUNCTION pos.start(p_company TEXT, p_store_id TEXT, p_store_name TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pos AS $$
DECLARE
  c zirr.companies;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF coalesce(btrim(p_store_id), '') = '' OR coalesce(btrim(p_store_name), '') = '' THEN
    RAISE EXCEPTION 'A store needs an id and a name' USING ERRCODE = 'check_violation';
  END IF;
  c := zirr.create_company(p_company, 'pos');
  INSERT INTO stores (id, org_id, name) VALUES (p_store_id, c.id::text, p_store_name);
  INSERT INTO memberships (user_id, org_id, store_id, role) VALUES (auth.uid(), c.id::text, NULL, 'superadmin');
  RETURN c.id::text;
END;
$$;
REVOKE ALL ON FUNCTION pos.start(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pos.start(TEXT, TEXT, TEXT) TO authenticated;

-- 10. Till sign-in (supabase/functions/pos-device-signin). Once the shared project's CAPTCHA protection is on, every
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

-- 11. Recorded so a later product migration can tell it was applied (zirr-starter docs/PLATFORM.md, rule 6).
INSERT INTO zirr.migrations (product, version, name)
VALUES ('pos', '20261129200000', '20261129200000_pos.sql')
ON CONFLICT DO NOTHING;
