-- Sprint 1: 生豆档案 / Lot / 供应商 / 仓位 / 入库单 / 库存流水 / 余额投影
-- 目标方言：PostgreSQL（Supabase）。本地运行时由 SQLite 适配层镜像同等约束。
-- 数量单位：整数克。时间：timestamptz。

create extension if not exists pgcrypto;

-- ========== 基础资料 ==========

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  name text not null,
  contact_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table if not exists locations (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  code text not null,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists green_bean_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  origin_country text not null,
  region text,
  name text not null,
  process_method text,
  variety text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table if not exists green_bean_lots (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  profile_id uuid not null references green_bean_profiles(id),
  supplier_id uuid not null references suppliers(id),
  supplier_lot_code text not null,
  received_date date,
  moisture_percent numeric(5,2),
  moisture_method text,
  density_value numeric(10,3),
  density_unit text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, supplier_id, supplier_lot_code)
);

-- ========== 库存单据 / 流水 / 余额 ==========

create table if not exists inventory_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  document_type text not null check (document_type in ('goods_receipt', 'reversal', 'quality_release', 'reservation', 'reservation_release')),
  status text not null check (status in ('draft', 'posted', 'reversed')),
  idempotency_key text not null,
  reference_document_id uuid references inventory_documents(id),
  notes text,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, idempotency_key)
);

create table if not exists inventory_document_lines (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references inventory_documents(id) on delete cascade,
  line_no integer not null,
  green_bean_lot_id uuid not null references green_bean_lots(id),
  location_id uuid not null references locations(id),
  quantity_grams integer not null check (quantity_grams > 0),
  quality_status text not null check (quality_status in ('pending', 'released', 'retest', 'quarantined', 'rejected')),
  unit_cost_per_gram_minor integer,
  currency_code text default 'CNY',
  unique (document_id, line_no)
);

create table if not exists inventory_balances (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  green_bean_lot_id uuid not null references green_bean_lots(id),
  location_id uuid not null references locations(id),
  on_hand_grams integer not null default 0 check (on_hand_grams >= 0),
  released_qty integer not null default 0 check (released_qty >= 0),
  pending_qty integer not null default 0 check (pending_qty >= 0),
  quarantined_qty integer not null default 0 check (quarantined_qty >= 0),
  rejected_qty integer not null default 0 check (rejected_qty >= 0),
  reserved_qty integer not null default 0 check (reserved_qty >= 0),
  updated_at timestamptz not null default now(),
  unique (owner_id, green_bean_lot_id, location_id),
  check (released_qty + pending_qty + quarantined_qty + rejected_qty <= on_hand_grams),
  check (reserved_qty <= released_qty)
);

-- 只追加；禁止 UPDATE/DELETE（应用层 + 可选 RLS/触发器在 Supabase 侧加固）
create table if not exists inventory_movements (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  document_id uuid not null references inventory_documents(id),
  document_line_id uuid references inventory_document_lines(id),
  green_bean_lot_id uuid not null references green_bean_lots(id),
  location_id uuid not null references locations(id),
  movement_type text not null,
  quantity_grams integer not null check (quantity_grams > 0),
  quality_status text not null,
  direction text not null check (direction in ('in', 'out')),
  balance_after_on_hand integer not null,
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_lot_idx
  on inventory_movements (owner_id, green_bean_lot_id, created_at);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details_json jsonb,
  created_at timestamptz not null default now()
);

-- RLS 占位：接入真实 Supabase 后按 auth.uid() 启用
-- alter table suppliers enable row level security;
