-- Mini-program consumer commerce schema, Staging-first.
-- No client role receives direct table access. Trusted server-side gateway only.
-- Payment remains offline_pending; no payment provider or paid state is enabled.

create table public.mp_storefronts (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  slug text not null unique,
  wechat_app_id text,
  status text not null default 'active' check (status in ('active','paused','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, studio_id, owner_id)
);
create index mp_storefronts_studio_status_idx on public.mp_storefronts(studio_id,status);

create table public.mp_customer_accounts (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  storefront_id text not null references public.mp_storefronts(id) on delete restrict,
  kind text not null default 'consumer' check (kind='consumer'),
  wx_openid text,
  wx_unionid text,
  preview_subject text,
  phone text,
  nickname text,
  b2b_status text not null default 'none' check (b2b_status='none'),
  created_at timestamptz not null default now(),
  disabled_at timestamptz,
  check (wx_openid is not null or preview_subject is not null),
  unique (id, storefront_id, studio_id, owner_id)
);
create unique index mp_customer_accounts_wx_per_storefront
  on public.mp_customer_accounts(storefront_id,wx_openid) where wx_openid is not null;
create unique index mp_customer_accounts_preview_per_storefront
  on public.mp_customer_accounts(storefront_id,preview_subject) where preview_subject is not null;
create index mp_customer_accounts_scope_idx on public.mp_customer_accounts(studio_id,owner_id,storefront_id);

create table public.mp_customer_sessions (
  token_hash text primary key check (length(token_hash)=64),
  refresh_hash text not null unique check (length(refresh_hash)=64),
  account_id text not null references public.mp_customer_accounts(id) on delete cascade,
  studio_id uuid not null,
  owner_id uuid not null,
  storefront_id text not null,
  expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (account_id,storefront_id,studio_id,owner_id)
    references public.mp_customer_accounts(id,storefront_id,studio_id,owner_id) on delete cascade
);
create index mp_customer_sessions_account_idx on public.mp_customer_sessions(account_id);
create index mp_customer_sessions_expiry_idx on public.mp_customer_sessions(expires_at,refresh_expires_at);

create table public.mp_customer_addresses (
  id text primary key,
  account_id text not null references public.mp_customer_accounts(id) on delete cascade,
  name text not null,
  phone text not null,
  province text not null,
  city text not null,
  district text not null,
  detail text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mp_customer_addresses_account_idx on public.mp_customer_addresses(account_id,created_at);
create unique index mp_customer_addresses_one_default_per_account
  on public.mp_customer_addresses(account_id) where is_default;

create table public.mp_idempotency (
  scope_key text primary key,
  request_hash text not null check (length(request_hash)=64),
  order_id text,
  address_id text,
  shipment_id text,
  created_at timestamptz not null default now()
);

create table public.mp_official_menu_skus (
  mp_sku_id text primary key,
  mp_product_id text not null,
  product_name text not null,
  sku_name text not null,
  net_weight_grams integer not null check (net_weight_grams>0),
  unit_label text not null check (unit_label in ('袋','盒')),
  price_minor integer not null check (price_minor>=0),
  bake_level text,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.mp_catalog_skus (
  id text primary key,
  storefront_id text not null references public.mp_storefronts(id) on delete cascade,
  mp_sku_id text not null references public.mp_official_menu_skus(mp_sku_id) on delete restrict,
  product_id text not null references public.products(id) on delete restrict,
  internal_sku_id text not null references public.skus(id) on delete restrict,
  product_name_snapshot text not null,
  sku_name_snapshot text not null,
  net_weight_grams integer not null check (net_weight_grams>0),
  unit_label text not null check (unit_label in ('袋','盒')),
  price_minor integer not null check (price_minor>=0),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (storefront_id,mp_sku_id),
  unique (storefront_id,internal_sku_id,mp_sku_id)
);
create index mp_catalog_skus_internal_idx on public.mp_catalog_skus(storefront_id,internal_sku_id,enabled);

create table public.mp_orders (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  storefront_id text not null references public.mp_storefronts(id) on delete restrict,
  customer_account_id text not null references public.mp_customer_accounts(id) on delete restrict,
  code text not null,
  status text not null default 'awaiting_confirmation'
    check (status in ('awaiting_confirmation','confirmed','preparing','partially_shipped','shipped','completed','cancelled')),
  payment_status text not null default 'offline_pending' check (payment_status='offline_pending'),
  shipping_address_snapshot jsonb not null,
  buyer_note text not null default '',
  subtotal_minor integer not null check (subtotal_minor>=0),
  shipping_fee_minor integer not null default 0 check (shipping_fee_minor>=0),
  total_minor integer not null check (total_minor=subtotal_minor+shipping_fee_minor),
  currency_code text not null default 'CNY' check (currency_code='CNY'),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  shipped_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (studio_id,code)
);
create index mp_orders_customer_idx on public.mp_orders(customer_account_id,created_at desc);
create index mp_orders_studio_status_idx on public.mp_orders(studio_id,status,created_at desc);
create index mp_orders_storefront_idx on public.mp_orders(storefront_id,created_at desc);

create table public.mp_order_items (
  id text primary key,
  order_id text not null references public.mp_orders(id) on delete cascade,
  line_no integer not null,
  mp_catalog_sku_id text not null references public.mp_catalog_skus(id) on delete restrict,
  internal_sku_id text not null references public.skus(id) on delete restrict,
  mp_sku_id_snapshot text not null,
  product_id_snapshot text not null,
  product_name_snapshot text not null,
  sku_name_snapshot text not null,
  net_weight_grams integer not null check (net_weight_grams>0),
  quantity_bags integer not null check (quantity_bags>0),
  unit_price_minor integer not null check (unit_price_minor>=0),
  line_total_minor integer not null check (line_total_minor=quantity_bags*unit_price_minor),
  created_at timestamptz not null default now(),
  unique (order_id,line_no)
);
create index mp_order_items_sku_idx on public.mp_order_items(internal_sku_id,order_id);

create table public.mp_order_reservations (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  order_id text not null references public.mp_orders(id) on delete cascade,
  order_item_id text not null references public.mp_order_items(id) on delete cascade,
  finished_lot_id text not null references public.finished_lots(id) on delete restrict,
  quantity_bags integer not null check (quantity_bags>0),
  fulfilled_bags integer not null default 0 check (fulfilled_bags>=0 and fulfilled_bags<=quantity_bags),
  status text not null default 'active' check (status in ('active','partially_fulfilled','fulfilled','released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mp_order_reservations_order_idx on public.mp_order_reservations(order_id,status);
create index mp_order_reservations_lot_idx on public.mp_order_reservations(finished_lot_id,status);

create table public.mp_shipments (
  id text primary key,
  studio_id uuid not null references public.studios(id) on delete restrict,
  owner_id uuid not null,
  order_id text not null references public.mp_orders(id) on delete restrict,
  code text not null,
  carrier_code text,
  carrier_name text,
  tracking_number text,
  status text not null default 'draft' check (status in ('draft','shipped','in_transit','delivered','exception','cancelled')),
  idempotency_key text not null check (length(idempotency_key) between 8 and 128),
  shipped_at timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (studio_id,code),
  unique (order_id,idempotency_key)
);
create index mp_shipments_order_idx on public.mp_shipments(order_id,created_at desc);
create index mp_shipments_tracking_idx on public.mp_shipments(tracking_number) where tracking_number is not null;

create table public.mp_shipment_lines (
  id text primary key,
  shipment_id text not null references public.mp_shipments(id) on delete cascade,
  order_item_id text not null references public.mp_order_items(id) on delete restrict,
  reservation_id text not null references public.mp_order_reservations(id) on delete restrict,
  finished_lot_id text not null references public.finished_lots(id) on delete restrict,
  quantity_bags integer not null check (quantity_bags>0),
  created_at timestamptz not null default now(),
  unique (shipment_id,reservation_id)
);
create index mp_shipment_lines_reservation_idx on public.mp_shipment_lines(reservation_id);

create table public.mp_shipment_events (
  id text primary key,
  shipment_id text not null references public.mp_shipments(id) on delete cascade,
  status text not null,
  note text,
  created_at timestamptz not null default now()
);
create index mp_shipment_events_shipment_idx on public.mp_shipment_events(shipment_id,created_at);

alter table public.mp_storefronts enable row level security;
alter table public.mp_customer_accounts enable row level security;
alter table public.mp_customer_sessions enable row level security;
alter table public.mp_customer_addresses enable row level security;
alter table public.mp_idempotency enable row level security;
alter table public.mp_official_menu_skus enable row level security;
alter table public.mp_catalog_skus enable row level security;
alter table public.mp_orders enable row level security;
alter table public.mp_order_items enable row level security;
alter table public.mp_order_reservations enable row level security;
alter table public.mp_shipments enable row level security;
alter table public.mp_shipment_lines enable row level security;
alter table public.mp_shipment_events enable row level security;

revoke all on public.mp_storefronts, public.mp_customer_accounts, public.mp_customer_sessions,
  public.mp_customer_addresses, public.mp_idempotency, public.mp_official_menu_skus,
  public.mp_catalog_skus, public.mp_orders, public.mp_order_items, public.mp_order_reservations,
  public.mp_shipments, public.mp_shipment_lines, public.mp_shipment_events
from public, anon, authenticated;

comment on table public.mp_orders is 'Consumer retail orders, separate from B2B public.orders.';
comment on table public.mp_catalog_skus is 'Explicit mapping from public mini-program SKU to a real studio SKU.';
comment on table public.mp_order_reservations is 'Retail reservation rows bound to exact order item and finished lot.';
comment on table public.mp_shipments is 'Consumer retail shipment and tracking records.';
