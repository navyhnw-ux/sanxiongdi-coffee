-- DRAFT ONLY. Do not apply this file to any hosted database.
-- It is intentionally outside supabase/migrations so check-migration-drift does not treat it as canonical.
-- Do not run `supabase db push` with this draft.
--
-- Consumers must stay out of auth.users. private.handle_new_user() is NOT modified:
-- a new auth user would become a studio owner, so mini-program login must never call Auth signup.
-- This draft also does not insert into studio_members or tenant_memberships.
-- No service_role, AppSecret, or gateway password is stored here.

-- customer_accounts: WeChat / preview identity, separate from studio members.
create table if not exists public.mp_customer_accounts (
  id text primary key,
  kind text not null default 'consumer' check (kind = 'consumer'),
  wx_openid text unique,
  wx_unionid text,
  preview_subject text unique,
  phone text,
  nickname text,
  b2b_status text not null default 'none' check (b2b_status = 'none'),
  created_at timestamptz not null default now(),
  disabled_at timestamptz,
  check (wx_openid is not null or preview_subject is not null)
);

-- Session hashes only. Raw tokens and WeChat session_key are not returned to clients.
create table if not exists public.mp_customer_sessions (
  token_hash text primary key,
  refresh_hash text not null unique,
  account_id text not null references public.mp_customer_accounts (id),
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
