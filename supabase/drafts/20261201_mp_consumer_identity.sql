-- DRAFT ONLY. Do not apply this file to any hosted database.
-- It is intentionally outside supabase/migrations so check-migration-drift does not treat it as canonical.
-- Do not run `supabase db push` with this draft.
--
-- Consumers must stay out of auth.users. private.handle_new_user() is NOT modified:
-- a new auth user would become a studio owner, so mini-program login must never call Auth signup.
-- This draft also does not insert into studio_members or tenant_memberships.
-- No service_role, AppSecret, or gateway password is stored here.

-- customer_accounts: WeChat / preview identity, separate from studio members.
-- Sessions and accounts are scoped to one storefront + studio + owner.
-- wx_openid is unique per storefront, not globally.
create table if not exists public.mp_customer_accounts (
  id text primary key,
  studio_id uuid not null,
  owner_id uuid not null,
  storefront_id text not null,
  kind text not null default 'consumer' check (kind = 'consumer'),
  wx_openid text,
  wx_unionid text,
  preview_subject text,
  phone text,
  nickname text,
  b2b_status text not null default 'none' check (b2b_status = 'none'),
  created_at timestamptz not null default now(),
  disabled_at timestamptz,
  check (wx_openid is not null or preview_subject is not null)
);

create unique index if not exists mp_customer_accounts_wx_per_storefront
  on public.mp_customer_accounts (storefront_id, wx_openid)
  where wx_openid is not null;

create unique index if not exists mp_customer_accounts_preview_per_storefront
  on public.mp_customer_accounts (storefront_id, preview_subject)
  where preview_subject is not null;

-- Session hashes only. Raw tokens and WeChat session_key are not stored.
create table if not exists public.mp_customer_sessions (
  token_hash text primary key,
  refresh_hash text not null unique,
  account_id text not null references public.mp_customer_accounts (id),
  studio_id uuid not null,
  owner_id uuid not null,
  storefront_id text not null,
  expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz
);

create table if not exists public.mp_customer_addresses (
  id text primary key,
  account_id text not null references public.mp_customer_accounts (id),
  name text not null,
  phone text not null,
  province text not null,
  city text not null,
  district text not null,
  detail text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.mp_idempotency (
  scope_key text primary key,
  request_hash text not null,
  order_id text,
  created_at timestamptz not null default now()
);

-- Future order columns (NOT applied): channel, customer_account_id, shipping_address_snapshot,
-- buyer_note, subtotal_minor, shipping_fee_minor, total_minor, payment_status.
-- V1 payment_status is only offline_pending. Do not add a paid state for WeChat Pay.

alter table public.mp_customer_accounts enable row level security;
alter table public.mp_customer_sessions enable row level security;
alter table public.mp_customer_addresses enable row level security;
alter table public.mp_idempotency enable row level security;

-- No policies: anon and authenticated (studio members) cannot read these tables.
revoke all on public.mp_customer_accounts from public, anon, authenticated;
revoke all on public.mp_customer_sessions from public, anon, authenticated;
revoke all on public.mp_customer_addresses from public, anon, authenticated;
revoke all on public.mp_idempotency from public, anon, authenticated;


-- Concurrency hardening for the cloud gateway. These objects remain DRAFT ONLY.
-- A partial unique index prevents two default addresses even if a caller bypasses
-- the application-level check.
create unique index if not exists mp_customer_addresses_one_default_per_account
  on public.mp_customer_addresses (account_id)
  where is_default;

-- Serialize address-default changes by locking the owning account row. The
-- caller is the trusted Edge Function only; clients never receive direct grants.
create or replace function public.mp_set_default_customer_address(
  p_account_id text,
  p_address_id text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_account_id text;
begin
  select a.id
    into v_account_id
    from public.mp_customer_accounts as a
   where a.id = p_account_id
     and a.disabled_at is null
   for update;

  if v_account_id is null then
    raise exception 'consumer account unavailable' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
      from public.mp_customer_addresses as addr
     where addr.id = p_address_id
       and addr.account_id = p_account_id
  ) then
    raise exception 'address not found' using errcode = 'P0002';
  end if;

  update public.mp_customer_addresses
     set is_default = false
   where account_id = p_account_id
     and is_default;

  update public.mp_customer_addresses
     set is_default = true
   where id = p_address_id
     and account_id = p_account_id;

  return true;
end;
$$;

revoke all on function public.mp_set_default_customer_address(text, text)
  from public, anon, authenticated;
grant execute on function public.mp_set_default_customer_address(text, text)
  to service_role;

-- Rotate both hashes in one UPDATE. A refresh token is single-use: concurrent
-- requests with the same old hash can produce at most one returned row.
-- Expiry windows are assigned by the database, not trusted from the client.
create or replace function public.mp_rotate_customer_session(
  p_old_refresh_hash text,
  p_new_token_hash text,
  p_new_refresh_hash text
)
returns table (
  account_id text,
  expires_at timestamptz,
  refresh_expires_at timestamptz
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  update public.mp_customer_sessions as s
     set token_hash = p_new_token_hash,
         refresh_hash = p_new_refresh_hash,
         expires_at = now() + interval '2 hours',
         refresh_expires_at = now() + interval '30 days'
    from public.mp_customer_accounts as a
   where s.account_id = a.id
     and s.refresh_hash = p_old_refresh_hash
     and s.revoked_at is null
     and s.refresh_expires_at > now()
     and a.disabled_at is null
  returning s.account_id, s.expires_at, s.refresh_expires_at;
$$;

revoke all on function public.mp_rotate_customer_session(text, text, text)
  from public, anon, authenticated;
grant execute on function public.mp_rotate_customer_session(text, text, text)
  to service_role;

-- Never expose these SECURITY DEFINER RPCs through the public Data API roles.
-- Run supabase db advisors and verify grants after Staging validation.
--
-- Address create/update/delete is one SECURITY DEFINER function in
-- supabase/drafts/20261202_mp_retail_rpcs.sql. Do not emulate a default-address
-- change with separate REST updates.
