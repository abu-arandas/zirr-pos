-- Zirr core: a company's people see only their company, only owners and admins manage it, and a product opens only
-- while the company's subscription to it is open. Runs as the API's own role, since a superuser skips RLS.

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'), -- owner of A
  ('aaaaaaaa-0000-0000-0000-000000000002'), -- member of A
  ('aaaaaaaa-0000-0000-0000-000000000003'); -- owner of B

set role authenticated;
set request.jwt.sub = 'aaaaaaaa-0000-0000-0000-000000000001';

do $$
declare
  a zirr.companies;
begin
  a := zirr.create_company('Alpha Trading', 'invoice', tax_number => '12345678');
  assert a.name = 'Alpha Trading' and a.tax_number = '12345678', 'create_company keeps what it was given';
  assert zirr.is_owner(a.id), 'the maker owns the company';
  assert zirr.can_use(a.id, 'invoice'), 'the first product starts as a trial';
  assert not zirr.can_use(a.id, 'erp'), 'other products stay closed';
  perform zirr.add_product(a.id, 'erp');
  assert zirr.can_use(a.id, 'erp'), 'an owner adds a product to the same company';
  insert into zirr.company_members (company_id, user_id) values (a.id, 'aaaaaaaa-0000-0000-0000-000000000002');
  begin
    update zirr.company_products set status = 'active' where company_id = a.id;
    raise exception 'an owner changed a subscription directly';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$ begin perform set_config('test.alpha', id::text, false) from zirr.companies where name = 'Alpha Trading'; end $$;
set role authenticated;
set request.jwt.sub = 'aaaaaaaa-0000-0000-0000-000000000003';

do $$
declare
  b zirr.companies;
  changed int;
begin
  b := zirr.create_company('Beta Foods', 'erp');
  assert (select count(*) from zirr.companies) = 1, 'sees another company';
  assert (select count(*) from zirr.company_members) = 1, 'sees another company''s people';
  assert (select count(*) from zirr.company_products) = 1, 'sees another company''s products';
  update zirr.companies set name = 'Taken' where name = 'Alpha Trading';
  get diagnostics changed = row_count;
  assert changed = 0, 'renamed another company';
  assert not zirr.can_use(current_setting('test.alpha')::uuid, 'invoice'), 'uses another company''s product';
  begin
    insert into zirr.company_members (company_id, user_id) values (current_setting('test.alpha')::uuid, 'aaaaaaaa-0000-0000-0000-000000000003');
    raise exception 'joined another company';
  exception when insufficient_privilege then null;
  end;
  begin
    perform zirr.add_product(current_setting('test.alpha')::uuid, 'pos');
    raise exception 'added a product to another company';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A plain member uses the products and cannot manage the company.
set request.jwt.sub = 'aaaaaaaa-0000-0000-0000-000000000002';

do $$
declare
  a uuid := (select id from zirr.companies where name = 'Alpha Trading');
  changed int;
begin
  assert a is not null, 'a member reads their company';
  assert zirr.can_use(a, 'invoice') and not zirr.is_owner(a, true), 'a member uses products and does not run them';
  update zirr.companies set name = 'Mine now' where id = a;
  get diagnostics changed = row_count;
  assert changed = 0, 'a member renamed the company';
  update zirr.company_members set role = 'owner' where company_id = a;
  get diagnostics changed = row_count;
  assert changed = 0, 'a member promoted someone';
  delete from zirr.company_members where company_id = a;
  get diagnostics changed = row_count;
  assert changed = 0, 'a member removed someone';
  begin
    perform zirr.add_product(a, 'pos');
    raise exception 'a member added a product';
  exception when insufficient_privilege then null;
  end;
end $$;

-- An admin manages people but cannot touch an owner or make one.
reset role;
update zirr.company_members set role = 'admin' where user_id = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;

do $$
declare
  a uuid := (select id from zirr.companies where name = 'Alpha Trading');
  changed int;
begin
  delete from zirr.company_members where company_id = a and user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  get diagnostics changed = row_count;
  assert changed = 0, 'an admin removed the owner';
  begin
    insert into zirr.company_members (company_id, user_id, role) values (a, 'aaaaaaaa-0000-0000-0000-000000000003', 'owner');
    raise exception 'an admin made an owner';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A paused subscription closes the product and keeps the company.
reset role;
update zirr.company_products set status = 'paused' where product = 'invoice';
set role authenticated;

do $$
begin
  assert not zirr.can_use((select id from zirr.companies where name = 'Alpha Trading'), 'invoice'), 'a paused product stays open';
end $$;

reset role;
set role anon;

do $$
begin
  assert (select count(*) from zirr.products) >= 4, 'the product list is public';
  begin
    perform count(*) from zirr.companies;
    raise exception 'signed-out visitors can read companies';
  exception when insufficient_privilege then null;
  end;
  begin
    perform zirr.create_company('Ghost', 'erp');
    raise exception 'signed-out visitors can make companies';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
