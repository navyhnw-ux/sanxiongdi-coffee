-- DRAFT ONLY — do not apply to any hosted database.
-- Intentionally under supabase/drafts/, not supabase/migrations/.
-- No production database has been changed by committing this draft.
--
-- Prerequisite: review against the exact Staging schema before converting this
-- draft into ordered migrations. Review the 20261201 consumer identity draft too.
--
-- Invariants:
-- 1. Consumers stay in mp_customer_accounts, never auth.users / studio_members.
-- 2. Every retail order is scoped to an explicit storefront + studio_id.
-- 3. Public SKU ids map to real internal skus; unmapped means unsellable.
-- 4. Available finished stock = released_bags - reserved_bags.
-- 5. Order creation + FIFO lot reservation is one PostgreSQL transaction/RPC.
-- 6. Shipment posting consumes exact reservations and appends stock movements.
-- 7. V1 payment remains offline_pending. No fake "paid" state.
-- 8. These tables are private to the trusted server-side Edge Function boundary.

create table if not exists public.mp_storefronts (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  slug text not null unique,
  wechat_app_id text,
  status text not null default 'active'
    check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mp_storefronts_studio_idx
  on public.mp_storefronts (studio_id, status);

-- Explicit bridge from public mini-program SKU to real studio SKU.
create table if not exists public.mp_catalog_skus (
  id text primary key,
  storefront_id text not null references public.mp_storefronts(id) on delete cascade,
  mp_sku_id text not null,
  product_id text not null,
  internal_sku_id text not null references public.skus(id) on delete restrict,
  product_name_snapshot text not null,
  sku_name_snapshot text not null,
  net_weight_grams integer not null check (net_weight_grams > 0),
  unit_label text not null check (unit_label in ('袋', '盒')),
  price_minor integer not null check (price_minor >= 0),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (storefront_id, mp_sku_id),
  unique (storefront_id, internal_sku_id, mp_sku_id)
);

create index if not exists mp_catalog_skus_internal_idx
  on public.mp_catalog_skus (storefront_id, internal_sku_id, enabled);

-- Separate retail orders from B2B public.orders (whose customer_id is a studio customer).
create table if not exists public.mp_orders (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  storefront_id text not null references public.mp_storefronts(id) on delete restrict,
  customer_account_id text not null
    references public.mp_customer_accounts(id) on delete restrict,
  code text not null,
  status text not null default 'awaiting_confirmation'
    check (status in (
      'awaiting_confirmation', 'confirmed', 'preparing',
      'partially_shipped', 'shipped', 'completed', 'cancelled'
    )),
  payment_status text not null default 'offline_pending'
    check (payment_status = 'offline_pending'),
  shipping_address_snapshot jsonb not null,
  buyer_note text not null default '',
  subtotal_minor integer not null check (subtotal_minor >= 0),
  shipping_fee_minor integer not null default 0 check (shipping_fee_minor >= 0),
  total_minor integer not null check (total_minor = subtotal_minor + shipping_fee_minor),
  currency_code text not null default 'CNY' check (currency_code = 'CNY'),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  shipped_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (studio_id, code)
);

create index if not exists mp_orders_customer_idx
  on public.mp_orders (customer_account_id, created_at desc);
create index if not exists mp_orders_studio_status_idx
  on public.mp_orders (studio_id, status, created_at desc);
create index if not exists mp_orders_storefront_idx
  on public.mp_orders (storefront_id, created_at desc);

create table if not exists public.mp_order_items (
  id text primary key,
  order_id text not null references public.mp_orders(id) on delete cascade,
  line_no integer not null,
  mp_catalog_sku_id text not null references public.mp_catalog_skus(id) on delete restrict,
  internal_sku_id text not null references public.skus(id) on delete restrict,
  mp_sku_id_snapshot text not null,
  product_id_snapshot text not null,
  product_name_snapshot text not null,
  sku_name_snapshot text not null,
  net_weight_grams integer not null check (net_weight_grams > 0),
  quantity_bags integer not null check (quantity_bags > 0),
  unit_price_minor integer not null check (unit_price_minor >= 0),
  line_total_minor integer not null
    check (line_total_minor = quantity_bags * unit_price_minor),
  created_at timestamptz not null default now(),
  unique (order_id, line_no)
);

create index if not exists mp_order_items_sku_idx
  on public.mp_order_items (internal_sku_id, order_id);

-- Exact lot allocation for each order line. Cancellation releases only
-- outstanding unfulfilled quantity; partial shipment consumes reservations.
create table if not exists public.mp_order_reservations (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  order_id text not null references public.mp_orders(id) on delete cascade,
  order_item_id text not null references public.mp_order_items(id) on delete cascade,
  finished_lot_id text not null references public.finished_lots(id) on delete restrict,
  quantity_bags integer not null check (quantity_bags > 0),
  fulfilled_bags integer not null default 0
    check (fulfilled_bags >= 0 and fulfilled_bags <= quantity_bags),
  status text not null default 'active'
    check (status in ('active', 'partially_fulfilled', 'fulfilled', 'released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mp_order_reservations_order_idx
  on public.mp_order_reservations (order_id, status);
create index if not exists mp_order_reservations_lot_idx
  on public.mp_order_reservations (finished_lot_id, status);

-- Retail shipment records are separate from B2B shipments / shipment_lines.
create table if not exists public.mp_shipments (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  order_id text not null references public.mp_orders(id) on delete restrict,
  code text not null,
  carrier_code text,
  carrier_name text,
  tracking_number text,
  status text not null default 'draft'
    check (status in ('draft', 'shipped', 'in_transit', 'delivered', 'exception', 'cancelled')),
  idempotency_key text not null,
  shipped_at timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (studio_id, code),
  unique (order_id, idempotency_key)
);

create index if not exists mp_shipments_order_idx
  on public.mp_shipments (order_id, created_at desc);
create index if not exists mp_shipments_tracking_idx
  on public.mp_shipments (tracking_number)
  where tracking_number is not null;

create table if not exists public.mp_shipment_lines (
  id text primary key,
  shipment_id text not null references public.mp_shipments(id) on delete cascade,
  order_item_id text not null references public.mp_order_items(id) on delete restrict,
  reservation_id text not null references public.mp_order_reservations(id) on delete restrict,
  finished_lot_id text not null references public.finished_lots(id) on delete restrict,
  quantity_bags integer not null check (quantity_bags > 0),
  created_at timestamptz not null default now()
);

create index if not exists mp_shipment_lines_reservation_idx
  on public.mp_shipment_lines (reservation_id);

-- Reuse the identity draft's idempotency table for address + order operations.
alter table public.mp_idempotency
  add column if not exists address_id text;

-- Defence in depth. No direct anon/authenticated access; only trusted Edge Function.
alter table public.mp_storefronts enable row level security;
alter table public.mp_catalog_skus enable row level security;
alter table public.mp_orders enable row level security;
alter table public.mp_order_items enable row level security;
alter table public.mp_order_reservations enable row level security;
alter table public.mp_shipments enable row level security;
alter table public.mp_shipment_lines enable row level security;

revoke all on public.mp_storefronts from public, anon, authenticated;
revoke all on public.mp_catalog_skus from public, anon, authenticated;
revoke all on public.mp_orders from public, anon, authenticated;
revoke all on public.mp_order_items from public, anon, authenticated;
revoke all on public.mp_order_reservations from public, anon, authenticated;
revoke all on public.mp_shipments from public, anon, authenticated;
revoke all on public.mp_shipment_lines from public, anon, authenticated;

comment on table public.mp_orders is
  'Mini-program retail orders; separate from B2B public.orders. Draft only.';
comment on table public.mp_catalog_skus is
  'Maps public mini-program SKU identifiers to real studio SKU and retail price.';
comment on table public.mp_order_reservations is
  'Exact released finished-lot allocations reserved for mini-program order lines.';
comment on table public.mp_shipments is
  'Consumer retail shipments and tracking status; separate from B2B shipment workflow.';

-- Official menu reference. These rows are the fixed price list, not internal SKUs.
-- A retail SKU stays unsellable until mp_catalog_skus points at a real skus.id.
create table if not exists public.mp_official_menu_skus (
  mp_sku_id text primary key,
  mp_product_id text not null,
  product_name text not null,
  sku_name text not null,
  net_weight_grams integer not null check (net_weight_grams > 0),
  unit_label text not null check (unit_label in ('袋', '盒')),
  price_minor integer not null check (price_minor >= 0),
  bake_level text
);

insert into public.mp_official_menu_skus
  (mp_sku_id, mp_product_id, product_name, sku_name, net_weight_grams, unit_label, price_minor, bake_level)
values
  ('rock_blend_1_227', 'rock_blend_1', '经济 · 岩石拼配 1', '227g', 227, '袋', 4580, '中深烘'),
  ('rock_blend_1_454', 'rock_blend_1', '经济 · 岩石拼配 1', '454g', 454, '袋', 6600, '中深烘'),
  ('rock_blend_1_908', 'rock_blend_1', '经济 · 岩石拼配 1', '908g', 908, '袋', 10800, '中深烘'),
  ('rock_blend_2_227', 'rock_blend_2', '经济 · 岩石拼配 2', '227g', 227, '袋', 4580, '中深烘'),
  ('rock_blend_2_454', 'rock_blend_2', '经济 · 岩石拼配 2', '454g', 454, '袋', 6600, '中深烘'),
  ('rock_blend_2_908', 'rock_blend_2', '经济 · 岩石拼配 2', '908g', 908, '袋', 10800, '中深烘'),
  ('spark_blend_227', 'spark_blend', '经典 · 星火拼配', '227g', 227, '袋', 5280, '标准深烘'),
  ('spark_blend_454', 'spark_blend', '经典 · 星火拼配', '454g', 454, '袋', 7650, '标准深烘'),
  ('spark_blend_908', 'spark_blend', '经典 · 星火拼配', '908g', 908, '袋', 12500, '标准深烘'),
  ('kitano_blend_227', 'kitano_blend', '精品 · 北野拼配', '227g', 227, '袋', 5280, '黄金中烘'),
  ('kitano_blend_454', 'kitano_blend', '精品 · 北野拼配', '454g', 454, '袋', 7650, '黄金中烘'),
  ('kitano_blend_908', 'kitano_blend', '精品 · 北野拼配', '908g', 908, '袋', 12500, '黄金中烘'),
  ('ethiopia_sidama_227', 'ethiopia_sidama', '应季 · 埃塞西达摩', '227g', 227, '袋', 5880, '中浅烘'),
  ('ethiopia_sidama_454', 'ethiopia_sidama', '应季 · 埃塞西达摩', '454g', 454, '袋', 8400, '中浅烘'),
  ('ethiopia_sidama_908', 'ethiopia_sidama', '应季 · 埃塞西达摩', '908g', 908, '袋', 13800, '中浅烘'),
  ('ethiopia_yirgacheffe_227', 'ethiopia_yirgacheffe', '应季 · 埃塞耶加雪菲', '227g', 227, '袋', 5880, '浅烘焙'),
  ('ethiopia_yirgacheffe_454', 'ethiopia_yirgacheffe', '应季 · 埃塞耶加雪菲', '454g', 454, '袋', 8400, '浅烘焙'),
  ('ethiopia_yirgacheffe_908', 'ethiopia_yirgacheffe', '应季 · 埃塞耶加雪菲', '908g', 908, '袋', 13500, '浅烘焙'),
  ('blind_box_18x4', 'blind_box', '18g×4 随机风味盲盒', '18g×4', 72, '盒', 1990, null)
on conflict (mp_sku_id) do nothing;

alter table public.mp_official_menu_skus enable row level security;
revoke all on public.mp_official_menu_skus from public, anon, authenticated;

-- REQUIRED TRANSACTIONAL RPC CONTRACTS — not executable in this schema-only draft.
--
-- mp_create_order:
--   * verify active customer + active storefront + enabled SKU mappings;
--   * recalculate prices from mp_catalog_skus; ignore all client price fields;
--   * insert order + items + idempotency record;
--   * reserve FIFO from finished_lots using released_bags - reserved_bags and
--     SELECT ... FOR UPDATE on every candidate lot;
--   * insert mp_order_reservations and increment reserved_bags;
--   * any shortfall rolls back the whole order; replay same key/hash returns
--     the existing order; same key with changed hash rejects.
--
-- mp_cancel_order:
--   * only awaiting_confirmation orders can be cancelled by consumer;
--   * lock order + reservations, release only unfulfilled reserved quantity;
--   * decrement finished_lots.reserved_bags and mark reservations released;
--   * idempotent and atomic.
--
-- mp_post_shipment:
--   * verify active studio member and allowed merchant role;
--   * lock order + exact reservations + finished_lots;
--   * enforce shipment quantity <= unfulfilled reservation;
--   * decrement on_hand_bags, released_bags and reserved_bags consistently;
--   * append finished_lot_movements and insert shipment + shipment lines;
--   * support partial shipments.
--
-- mp_update_shipment_tracking:
--   * verify merchant role and validate carrier / tracking number;
--   * add shipment event history before promising automatic carrier polling.
--
-- Do not add WeChat Pay here. Merchant credentials, platform certificates,
-- signature verification, callback replay protection, refunds and reconciliation
-- require a separate approved payment implementation. Keep offline_pending only.
