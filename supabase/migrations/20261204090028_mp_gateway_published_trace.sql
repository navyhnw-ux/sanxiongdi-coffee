-- Public snapshots are approved separately from the internal production record.
create table public.mp_trace_publications (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  storefront_id text not null,
  studio_id uuid not null,
  owner_id uuid not null,
  finished_lot_id text not null references public.finished_lots(id) on delete restrict,
  product_name text not null check (length(btrim(product_name)) between 1 and 120),
  lot_code text not null check (length(btrim(lot_code)) between 1 and 80),
  packed_at timestamptz,
  events jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(events) = 'array' then jsonb_array_length(events) <= 50 else false end
  ),
  published_by uuid,
  published_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (storefront_id, studio_id, owner_id)
    references public.mp_storefronts(id, studio_id, owner_id) on delete restrict,
  check ((published_at is null) = (published_by is null))
);

create unique index mp_trace_one_active_publication_per_lot
  on public.mp_trace_publications (storefront_id,finished_lot_id)
  where published_at is not null and revoked_at is null;

alter table public.mp_trace_publications enable row level security;
revoke all on public.mp_trace_publications from public, anon, authenticated;
grant select, insert, update on public.mp_trace_publications to service_role;

create function public.mp_read_public_trace(p_code_hash text)
returns jsonb
language sql stable
security invoker
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'productName', trace.product_name,
    'lotCode', trace.lot_code,
    'packedAt', trace.packed_at,
    'events', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'stage', btrim(item->>'stage'),
        'title', btrim(item->>'title'),
        'occurredAt', case when jsonb_typeof(item->'occurredAt')='string'
          then left(btrim(item->>'occurredAt'),40) end,
        'location', case when jsonb_typeof(item->'location')='string'
          then left(btrim(item->>'location'),120) end,
        'note', case when jsonb_typeof(item->'note')='string'
          then left(btrim(item->>'note'),500) end
      )) order by sequence)
      from jsonb_array_elements(trace.events) with ordinality as public_event(item,sequence)
      where jsonb_typeof(item->'stage')='string' and length(btrim(item->>'stage')) between 1 and 40
        and jsonb_typeof(item->'title')='string' and length(btrim(item->>'title')) between 1 and 120
    ), '[]'::jsonb)
  ))
  from public.mp_trace_publications trace
  join public.mp_storefronts store
    on (store.id,store.studio_id,store.owner_id)=(trace.storefront_id,trace.studio_id,trace.owner_id)
  join public.finished_lots lot
    on (lot.id,lot.studio_id,lot.owner_id)=(trace.finished_lot_id,trace.studio_id,trace.owner_id)
  where trace.code_hash=p_code_hash and trace.published_at<=now() and trace.revoked_at is null
    and store.status='active' and not lot.is_demo and lot.quality_status='released'
    and exists (
      select 1 from public.mp_catalog_skus mapping
      join public.skus sku on sku.id=mapping.internal_sku_id and sku.product_id=mapping.product_id
      join public.mp_official_menu_skus menu on menu.mp_sku_id=mapping.mp_sku_id
      where mapping.storefront_id=store.id and mapping.enabled and sku.id=lot.sku_id
        and sku.studio_id=lot.studio_id and sku.owner_id=lot.owner_id
        and sku.net_weight_grams=menu.net_weight_grams and sku.unit_label=menu.unit_label
        and mapping.price_minor=menu.price_minor
    );
$$;

revoke all on function public.mp_read_public_trace(text) from public, anon, authenticated;
grant execute on function public.mp_read_public_trace(text) to service_role;
