-- Zirr Cloud isolation. Runs as the API's own role, since a superuser skips row-level security.
-- Two companies, A (Amal) and B (Basel), each run Zirr POS. Dana is a till in A's store; Xavier has a Zirr
-- login and nothing else. Nobody reaches another company's stores, staff or sales.

insert into auth.users (id) values
  ('aaaaaaaa-0000-4000-8000-000000000001'),  -- Amal, owner of A
  ('bbbbbbbb-0000-4000-8000-000000000002'),  -- Basel, owner of B
  ('dddddddd-0000-4000-8000-000000000004'),  -- Dana, A's till device
  ('eeeeeeee-0000-4000-8000-000000000005');  -- Xavier, signed up, no company

set role authenticated;

-- ------------------------------------------------ A opens a company with Zirr POS and a store
set request.jwt.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select id as a from zirr.create_company('Amal Market', 'pos') \gset
select set_config('test.a', :'a', false) \g /dev/null

insert into pos.stores (id, org_id, name) values ('store-a1', :'a', 'Amal Downtown');
insert into pos.categories (id, name, color, store_id) values ('cat-a', 'Drinks', '#ff0000', 'store-a1');
insert into pos.products (id, name, price, cost, category, sku, stock, min_stock, image, store_id)
  values ('prod-a', 'Water', 0.5, 0.2, 'cat-a', 'W-1', 10, 2, '', 'store-a1');
insert into pos.user_accounts (id, name, role, pin, store_id) values ('staff-a', 'Sara', 'cashier', 'hash-1234', 'store-a1');
insert into pos.transactions (id, date, items, subtotal, discount, discount_type, discount_value, tax, total,
                              payment_method, status, store_id)
  values ('tx-a', now(), '[]', 10, 0, 'none', 0, 1.6, 11.6, 'cash', 'completed', 'store-a1');

do $$
begin
  assert (select count(*) from pos.products) = 1, 'the owner sees their own products';
  assert (select count(*) from pos.fleet_summary(current_setting('test.a'), now() - interval '1 day')) = 1,
    'the owner sees their store in the fleet summary';
end $$;

-- A terminal pushes its staff the way the app does (src/lib/supabase/accounts.ts): DO NOTHING for new rows, then
-- a plain UPDATE. A real upsert would read EXCLUDED.pin, which the API role may write but never read.
insert into pos.user_accounts (id, name, role, pin, store_id) values ('staff-a', 'Sara', 'cashier', 'hash-9999', 'store-a1')
  on conflict (id) do nothing;
update pos.user_accounts set name = 'Sara K', pin = 'hash-1234' where id = 'staff-a';
do $$
begin
  begin
    insert into pos.user_accounts (id, name, role, pin, store_id) values ('staff-a', 'Sara', 'cashier', 'x', 'store-a1')
      on conflict (id) do update set pin = excluded.pin;
    raise exception 'the API role read a PIN hash through EXCLUDED';
  exception when insufficient_privilege then null;
  end;
end $$;
update pos.user_accounts set name = 'Sara' where id = 'staff-a';

-- A adds Dana as the store's till.
select pos.set_membership('dddddddd-0000-4000-8000-000000000004', :'a', 'store-a1', 'cashier');

do $$
begin
  assert exists (select 1 from zirr.company_members
                 where company_id = current_setting('test.a')::uuid
                   and user_id = 'dddddddd-0000-4000-8000-000000000004' and role = 'member'),
    'a POS membership makes the till a member of the company';
end $$;

-- ------------------------------------------------ the till sees its store and logs staff in
set request.jwt.sub = 'dddddddd-0000-4000-8000-000000000004';

do $$
begin
  assert (select count(*) from pos.products) = 1, 'the till sees its store''s products';
  assert (select count(*) from pos.user_accounts_public) = 1, 'the till sees its store''s staff';
  assert (select count(*) from pos.verify_login('Sara', 'hash-1234', 'store-a1')) = 1, 'the till logs Sara in';
  assert (select count(*) from pos.verify_login('Sara', 'hash-1234', null)) = 0, 'a login must name its store';
  assert pos.pos_store_count() >= 2, 'Zirr Cloud never reads as a single-store install';
  begin
    perform pos.set_membership('eeeeeeee-0000-4000-8000-000000000005', current_setting('test.a'), 'store-a1', 'cashier');
    raise exception 'a till added people';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ------------------------------------------------ B has its own company and sees none of A's
set request.jwt.sub = 'bbbbbbbb-0000-4000-8000-000000000002';
select pos.start('Basel Bakery', 'store-b1', 'Basel Bakery') as b \gset
select set_config('test.b', :'b', false) \g /dev/null

do $$
begin
  assert (select count(*) from pos.memberships where role = 'superadmin' and store_id is null) = 1,
    'pos.start makes the owner the organization''s super-admin';
  assert (select count(*) from pos.stores) = 1, 'pos.start opens the first store';
  begin
    perform pos.start('Copycat', 'store-a1', 'Taken');
    raise exception 'opened a store under an id another company holds';
  exception when unique_violation then null;
  end;
end $$;

do $$
declare
  changed int;
begin
  assert (select count(*) from pos.stores) = 1, 'sees another company''s stores';
  assert (select count(*) from pos.products) = 0, 'sees another company''s products';
  assert (select count(*) from pos.categories) = 0, 'sees another company''s categories';
  assert (select count(*) from pos.transactions) = 0, 'sees another company''s sales';
  assert (select count(*) from pos.user_accounts_public) = 0, 'sees another company''s staff';
  assert (select count(*) from pos.memberships where org_id = current_setting('test.a')) = 0,
    'sees another company''s memberships';
  assert (select count(*) from pos.fleet_summary(current_setting('test.a'), now() - interval '1 day')) = 0,
    'reads another company''s fleet summary';
  assert (select count(*) from pos.verify_login('Sara', 'hash-1234', 'store-a1')) = 0,
    'tried a PIN against another company''s staff';

  update pos.products set price = 0 where id = 'prod-a';
  get diagnostics changed = row_count;
  assert changed = 0, 'changed another company''s products';
  delete from pos.transactions where id = 'tx-a';
  get diagnostics changed = row_count;
  assert changed = 0, 'deleted another company''s sales';

  begin
    insert into pos.products (id, name, price, cost, sku, stock, min_stock, image, store_id)
      values ('planted', 'Planted', 1, 1, 'P', 1, 1, '', 'store-a1');
    raise exception 'added a product to another company''s store';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into pos.stores (id, org_id, name) values ('store-fake', current_setting('test.a'), 'Fake');
    raise exception 'opened a store in another company';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pos.set_membership('bbbbbbbb-0000-4000-8000-000000000002', current_setting('test.a'), 'store-a1', 'admin');
    raise exception 'gave themselves a membership in another company';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pos.set_membership('dddddddd-0000-4000-8000-000000000004', current_setting('test.b'), 'store-a1', 'cashier');
    raise exception 'named another company''s store in their own membership';
  exception when insufficient_privilege then null;
  end;
  begin
    update pos.stores set org_id = current_setting('test.a') where id = 'store-b1';
    raise exception 'moved a store to another company';
  exception when check_violation or insufficient_privilege then null;
  end;
  begin
    insert into pos.stores (id, org_id, name) values ('store-bad', 'not-a-company', 'Nowhere');
    raise exception 'opened a store outside any company';
  exception when invalid_text_representation or insufficient_privilege then null;
  end;
end $$;

-- ------------------------------------------------ a Zirr login without the company gets nothing
set request.jwt.sub = 'eeeeeeee-0000-4000-8000-000000000005';

do $$
begin
  assert (select count(*) from pos.stores) = 0, 'an outsider sees stores';
  assert (select count(*) from pos.products) = 0, 'an outsider sees products';
  assert (select count(*) from pos.verify_login('Sara', 'hash-1234', 'store-a1')) = 0, 'an outsider logs staff in';
end $$;

-- ------------------------------------------------ pausing Zirr POS closes the stores and keeps the data
reset role;
update zirr.company_products set status = 'paused' where company_id = :'a' and product = 'pos';
set role authenticated;

set request.jwt.sub = 'dddddddd-0000-4000-8000-000000000004';
do $$
begin
  assert (select count(*) from pos.products) = 0, 'a paused company''s till still syncs';
  assert (select count(*) from pos.verify_login('Sara', 'hash-1234', 'store-a1')) = 0, 'a paused till logs staff in';
end $$;

set request.jwt.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
begin
  assert (select count(*) from pos.products) = 0, 'a paused owner still reaches the store';
end $$;

reset role;
do $$
begin
  assert (select count(*) from pos.products where store_id = 'store-a1') = 1, 'pausing deleted the products';
end $$;

-- ------------------------------------------------ signed-out visitors get nothing
set role anon;
do $$
begin
  begin
    perform pos.verify_login('Sara', 'hash-1234', 'store-a1');
    raise exception 'a signed-out visitor called verify_login';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from pos.user_accounts_public;
    raise exception 'a signed-out visitor read staff';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from pos.products) = 0, 'a signed-out visitor reads products';
end $$;
reset role;
