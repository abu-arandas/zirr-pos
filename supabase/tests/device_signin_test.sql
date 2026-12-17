-- Till sign-in checks (supabase/functions/pos-device-signin, bridge.sql section 10): only accounts that use POS get
-- through, wrong passwords slow an account and an address down, and the API roles can call none of it.
-- Owen owns a company with Zirr POS, Tia is a till in its store, Sam signed up to a shop and uses nothing else.

insert into auth.users (id, email) values
  ('71000000-0000-4000-8000-000000000001', 'owen@till.test'),
  ('71000000-0000-4000-8000-000000000002', 'Tia@Till.test'),
  ('71000000-0000-4000-8000-000000000003', 'sam@till.test');

set role authenticated;
set request.jwt.sub = '71000000-0000-4000-8000-000000000001';
select id as c from zirr.create_company('Owen Retail', 'pos') \gset
insert into pos.stores (id, org_id, name) values ('store-till', :'c', 'Owen Main');
select pos.set_membership('71000000-0000-4000-8000-000000000002', :'c', 'store-till', 'cashier');

-- A signed-in person reaches neither the functions nor the table.
do $$
begin
  begin
    perform pos.device_signin_check('owen@till.test', '1.1.1.1');
    raise exception 'authenticated could call device_signin_check';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pos.device_signin_failed('owen@till.test', '1.1.1.1');
    raise exception 'authenticated could call device_signin_failed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from pos.device_signin_failures;
    raise exception 'authenticated could read device_signin_failures';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role anon;
do $$
begin
  perform pos.device_signin_check('owen@till.test', '1.1.1.1');
  raise exception 'anon could call device_signin_check';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
do $$
begin
  assert pos.device_signin_check('owen@till.test', '10.0.0.1') = 'ok', 'the owner of a company with POS may sign in';
  assert pos.device_signin_check(' TIA@till.test ', '10.0.0.1') = 'ok', 'a till with a POS membership may, in any case';
  assert pos.device_signin_check('sam@till.test', '10.0.0.2') = 'refused', 'an account without POS is refused';
  assert pos.device_signin_check('nobody@till.test', '10.0.0.2') = 'refused', 'an unknown email is refused the same way';
  assert (select count(*) from pos.device_signin_failures where ip = '10.0.0.2') = 2, 'refusals count as failed tries';

  -- Five wrong passwords for one account: it waits, from any address, while another account still signs in.
  for i in 1..5 loop
    perform pos.device_signin_failed('Tia@till.test', '10.0.0.3');
  end loop;
  assert pos.device_signin_check('tia@till.test', '10.0.0.9') = 'wait', 'an account waits after 5 failed tries';
  assert pos.device_signin_check('owen@till.test', '10.0.0.9') = 'ok', 'other accounts are not slowed down';

  -- Twenty failed tries from one address: every account waits there.
  for i in 1..20 loop
    perform pos.device_signin_failed('guess' || i || '@till.test', '10.0.0.4');
  end loop;
  assert pos.device_signin_check('owen@till.test', '10.0.0.4') = 'wait', 'an address waits after 20 failed tries';

  -- Old tries no longer count, and are cleared after a day.
  update pos.device_signin_failures set at = now() - interval '2 days' where email = 'tia@till.test';
  assert pos.device_signin_check('tia@till.test', '10.0.0.9') = 'ok', 'the wait ends';
  assert not exists (select 1 from pos.device_signin_failures where email = 'tia@till.test'), 'day-old tries are deleted';
end $$;
reset role;

-- The migration recorded itself.
do $$
begin
  assert exists (select 1 from zirr.migrations where product = 'pos' and version = '20261217120000'),
    'the device sign-in migration is recorded';
end $$;
