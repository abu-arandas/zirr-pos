-- Live update for the shared Zirr project: brings a database that already ran 20261129200000_pos.sql up to the
-- current generated schema for pos.memberships. A fresh database gets all of this from 20261129200000_pos.sql
-- (generated from src/db/multi-store-schema.sql and supabase/zirr/bridge.sql), so here every step is a no-op.
--
-- Fixes three Supabase performance advisor findings on pos.memberships:
--   1. no_primary_key: a surrogate uuid key; the unique (user_id, org_id, store) index stays the uniqueness rule.
--   2. auth_rls_initplan: memberships_self_read calls auth.uid() once per query, not once per row.
--   3. unindexed_foreign_keys: company_id (references zirr.companies, on delete cascade) gets an index.

ALTER TABLE pos.memberships ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid();
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = 'pos.memberships'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE pos.memberships ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);
  END IF;
END $$;

ALTER POLICY memberships_self_read ON pos.memberships
  USING (user_id = (SELECT auth.uid()) OR pos.is_superadmin(org_id));

CREATE INDEX IF NOT EXISTS memberships_company_idx ON pos.memberships (company_id);
