-- Zirr core: the one data model every Zirr product shares (docs/PLATFORM.md).
--
-- All Zirr products live in one Supabase project with one Supabase Auth. This schema holds what they share: the
-- companies that buy Zirr, the people in each company, and which products each company runs. Each product keeps its
-- own tables in its own schema, named after its product code (erp keeps public for now, commerce, invoice, pos, ...),
-- and points its company_id columns at zirr.companies. A company that adds a product keeps its data: the new product
-- reads the same company, the same people and the same login.
--
-- The file is the same in every repo that carries it; zirr-starter holds the original. Change it there first.

create schema if not exists zirr;
grant usage on schema zirr to anon, authenticated, service_role;

-- ---------------------------------------------------------------- the products a company can run

create table if not exists zirr.products (
  code text primary key check (code ~ '^[a-z]{2,20}$'),
  name text not null,
  name_ar text not null,
  -- Shown to buyers only once it is true.
  live boolean not null default false
);

insert into zirr.products (code, name, name_ar, live) values
  ('erp', 'Zirr ERP', 'زر للموارد', true),
  ('pos', 'Zirr POS', 'زر كاشير', true),
  ('commerce', 'Zirr Commerce', 'زر للمتاجر', true),
  ('invoice', 'Zirr Invoice', 'زر للفوترة', false),
  ('hr', 'Zirr HR', 'زر للموارد البشرية', false),
  ('crm', 'Zirr CRM', 'زر للعملاء', false),
  ('field', 'Zirr Field', 'زر الميداني', false),
  ('fleet', 'Zirr Fleet', 'زر للأساطيل', false),
  ('projects', 'Zirr Projects', 'زر للمشاريع', false),
  ('school', 'Zirr School', 'زر للمدارس', false)
on conflict (code) do nothing;

-- ---------------------------------------------------------------- companies, their people and their products

create table if not exists zirr.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  name_ar text check (name_ar is null or length(trim(name_ar)) between 1 and 200),
  -- The company's tax number (الرقم الضريبي), when it has given one. JoFotara and every invoice use it.
  tax_number text check (tax_number is null or tax_number ~ '^[0-9]{6,15}$'),
  phone text check (phone is null or phone ~ '^[0-9]{9,14}$'),
  address text check (address is null or length(address) <= 300),
  created_at timestamptz not null default now()
);

create table if not exists zirr.company_members (
  company_id uuid not null references zirr.companies on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  -- owner: runs the company's account and its products. admin: manages people. member: uses the products.
  -- What a member may do inside a product (cashier, accountant, ...) is that product's own business.
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create index if not exists company_members_user on zirr.company_members (user_id);

create table if not exists zirr.company_products (
  company_id uuid not null references zirr.companies on delete cascade,
  product text not null references zirr.products,
  -- trial and active open the product; paused and ended close it and keep the data.
  status text not null default 'trial' check (status in ('trial', 'active', 'paused', 'ended')),
  started_at timestamptz not null default now(),
  ends_at timestamptz,
  primary key (company_id, product)
);

-- Which version of each product's own migrations is in this project. erp keeps the Supabase CLI's history
-- (supabase_migrations.schema_migrations); every other product records its files here.
create table if not exists zirr.migrations (
  product text not null references zirr.products,
  version text not null,
  name text not null,
  applied_at timestamptz not null default now(),
  primary key (product, version)
);

-- ---------------------------------------------------------------- the checks every product's policies use

-- Whether the signed-in person belongs to [company]. Security definer, so policies on company_members can use it
-- without recursing into their own policy.
create or replace function zirr.is_member(company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from zirr.company_members where company_id = company and user_id = (select auth.uid()))
$$;

-- Whether the signed-in person runs [company]: an owner, or an admin when [admins] is true.
create or replace function zirr.is_owner(company uuid, admins boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from zirr.company_members
    where company_id = company and user_id = (select auth.uid())
      and (role = 'owner' or (admins and role = 'admin'))
  )
$$;

-- Whether the signed-in person may use [product] for [company]: they belong to it and its subscription is open.
-- Every table a product adds checks this in its policies.
create or replace function zirr.can_use(company uuid, product text) returns boolean
language sql stable security definer set search_path = '' as $$
  select zirr.is_member(company) and exists (
    select 1 from zirr.company_products p
    where p.company_id = company and p.product = can_use.product and p.status in ('trial', 'active')
      and (p.ends_at is null or p.ends_at > now())
  )
$$;

-- Makes a company with the signed-in person as its owner and starts a trial of [product], in one step. The only way
-- an app makes a company.
create or replace function zirr.create_company(
  name text, product text, tax_number text default null, phone text default null, address text default null,
  name_ar text default null
) returns zirr.companies
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  made zirr.companies;
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into zirr.companies (name, name_ar, tax_number, phone, address)
    values (trim(create_company.name), nullif(trim(create_company.name_ar), ''), nullif(trim(create_company.tax_number), ''),
            nullif(trim(create_company.phone), ''), nullif(trim(create_company.address), ''))
    returning * into made;
  insert into zirr.company_members (company_id, user_id, role) values (made.id, (select auth.uid()), 'owner');
  insert into zirr.company_products (company_id, product) values (made.id, create_company.product);
  return made;
end $$;

-- Starts a trial of another product for a company the signed-in person owns. Its data is already there: the new
-- product reads the same company and the same people. Does nothing when the company already has the product.
create or replace function zirr.add_product(company uuid, product text) returns zirr.company_products
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  got zirr.company_products;
begin
  if not zirr.is_owner(company) then raise exception 'only an owner adds products' using errcode = '42501'; end if;
  insert into zirr.company_products (company_id, product) values (company, add_product.product)
    on conflict (company_id, product) do nothing;
  select * into got from zirr.company_products p where p.company_id = company and p.product = add_product.product;
  return got;
end $$;

revoke all on function zirr.create_company, zirr.add_product from public, anon;
grant execute on function zirr.create_company, zirr.add_product to authenticated;
grant execute on function zirr.is_member, zirr.is_owner, zirr.can_use to authenticated, service_role;
revoke all on function zirr.is_member, zirr.is_owner, zirr.can_use from public, anon;

-- ---------------------------------------------------------------- who sees what

alter table zirr.products enable row level security;
alter table zirr.companies enable row level security;
alter table zirr.company_members enable row level security;
alter table zirr.company_products enable row level security;
alter table zirr.migrations enable row level security;

grant select on zirr.products to anon, authenticated;
create policy "products: everyone reads" on zirr.products for select to anon, authenticated using (true);

grant select on zirr.companies to authenticated;
grant update (name, name_ar, tax_number, phone, address) on zirr.companies to authenticated;
create policy "companies: members read" on zirr.companies
  for select to authenticated using (zirr.is_member(id));
create policy "companies: owners and admins change" on zirr.companies
  for update to authenticated using (zirr.is_owner(id, true)) with check (zirr.is_owner(id, true));
-- No insert policy (create_company makes them) and no delete policy (a company is closed by support, not an app).

grant select, insert, update, delete on zirr.company_members to authenticated;
create policy "company_members: members read their company" on zirr.company_members
  for select to authenticated using (zirr.is_member(company_id));
-- Only an owner makes another owner.
create policy "company_members: owners and admins add" on zirr.company_members
  for insert to authenticated
  with check (zirr.is_owner(company_id, true) and (role <> 'owner' or zirr.is_owner(company_id)));
create policy "company_members: owners and admins change others" on zirr.company_members
  for update to authenticated
  using (zirr.is_owner(company_id, true) and user_id <> (select auth.uid()) and (role <> 'owner' or zirr.is_owner(company_id)))
  with check (zirr.is_owner(company_id, true) and (role <> 'owner' or zirr.is_owner(company_id)));
create policy "company_members: owners and admins remove others" on zirr.company_members
  for delete to authenticated
  using (zirr.is_owner(company_id, true) and user_id <> (select auth.uid()) and (role <> 'owner' or zirr.is_owner(company_id)));

-- Subscriptions change through add_product and through support (the service role), never by a direct write.
grant select on zirr.company_products to authenticated;
create policy "company_products: members read" on zirr.company_products
  for select to authenticated using (zirr.is_member(company_id));

-- zirr.migrations: no policies and no grants; only the service role and the migrations themselves reach it.
revoke all on zirr.migrations from anon, authenticated;

grant all on all tables in schema zirr to service_role;
