-- Till sign-in checks (supabase/functions/pos-device-signin, bridge.sql section 10): only accounts that use POS get
-- through, every try counts until it signs in (parallel ones too), and the API roles can call none of it.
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
    perform pos.device_signin_begin('owen@till.test', '1.1.1.1');
    raise exception 'authenticated could call device_signin_begin';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pos.device_signin_passed(1);
    raise exception 'authenticated could call device_signin_passed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from pos.device_signin_attempts;
    raise exception 'authenticated could read device_signin_attempts';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role anon;
do $$
begin
  perform pos.device_signin_begin('owen@till.test', '1.1.1.1');
  raise exception 'anon could call device_signin_begin';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
do $$
declare
  v JSONB;
begin
  v := pos.device_signin_begin('owen@till.test', '10.0.0.1');
  assert v->>'verdict' = 'ok' and v ? 'attempt', 'the owner of a company with POS may sign in';
  assert exists (select 1 from pos.device_signin_attempts where id = (v->>'attempt')::bigint),
    'the try is written down before its password is checked';
  perform pos.device_signin_passed((v->>'attempt')::bigint);
  assert not exists (select 1 from pos.device_signin_attempts where email = 'owen@till.test'),
    'a try that signed in is struck off';

  assert pos.device_signin_begin(' TIA@till.test ', '10.0.0.1')->>'verdict' = 'ok', 'a till with a POS membership may, in any case';
  assert pos.device_signin_begin('sam@till.test', '10.0.0.2')->>'verdict' = 'refused', 'an account without POS is refused';
  assert pos.device_signin_begin('nobody@till.test', '10.0.0.2')->>'verdict' = 'refused', 'an unknown email is refused the same way';
  assert (select count(*) from pos.device_signin_attempts where ip = '10.0.0.2') = 2, 'refusals count as tries';

  -- Tries that never sign in (wrong passwords, or sent in parallel and not yet answered) count: the sixth waits,
  -- from any address, while another account still signs in.
  for i in 1..4 loop
    assert pos.device_signin_begin('Tia@till.test', '10.0.0.3')->>'verdict' = 'ok', 'tries 2 to 5 go ahead';
  end loop;
  assert pos.device_signin_begin('tia@till.test', '10.0.0.9')->>'verdict' = 'wait', 'an account waits after 5 open tries';
  assert (select count(*) from pos.device_signin_attempts where email = 'tia@till.test') = 5, 'a wait is not written down';
  assert pos.device_signin_begin('owen@till.test', '10.0.0.9')->>'verdict' = 'ok', 'other accounts are not slowed down';

  -- Twenty tries from one address: every account waits there. An unknown address is not limited as one.
  for i in 1..20 loop
    perform pos.device_signin_begin('guess' || i || '@till.test', '10.0.0.4');
  end loop;
  assert pos.device_signin_begin('owen@till.test', '10.0.0.4')->>'verdict' = 'wait', 'an address waits after 20 tries';
  for i in 1..20 loop
    perform pos.device_signin_begin('blind' || i || '@till.test', '');
  end loop;
  assert pos.device_signin_begin('owen@till.test', '')->>'verdict' = 'ok', 'tries with no address share no limit';

  -- Old tries no longer count, and are cleared after a day.
  update pos.device_signin_attempts set at = now() - interval '2 days' where email = 'tia@till.test';
  assert pos.device_signin_begin('tia@till.test', '10.0.0.9')->>'verdict' = 'ok', 'the wait ends';
  assert (select count(*) from pos.device_signin_attempts where email = 'tia@till.test') = 1, 'day-old tries are deleted';
end $$;
reset role;

-- The migration recorded itself.
do $$
begin
  assert exists (select 1 from zirr.migrations where product = 'pos' and version = '20261217120000'),
    'the device sign-in migration is recorded';
end $$;
