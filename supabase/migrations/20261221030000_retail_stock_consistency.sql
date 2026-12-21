create or replace function public.mp_read_public_catalog(p_storefront_id text)
returns table (
  product_id text, product_name text, sku_id text, sku_name text, net_weight_grams integer,
  unit_label text, price_minor integer, bake_level text, in_stock boolean
)
language sql stable
security invoker
set search_path = ''
as $$
  select m.mp_product_id, m.product_name, m.mp_sku_id, m.sku_name, m.net_weight_grams,
    m.unit_label, m.price_minor, m.bake_level, exists (
      select 1 from public.finished_lots lot
       where lot.studio_id = sf.studio_id and lot.owner_id = sf.owner_id and lot.sku_id = s.id
         and lot.quality_status = 'released' and not lot.is_demo
         and least(lot.on_hand_bags, lot.released_bags) > lot.reserved_bags
    )
  from public.mp_storefronts sf
  join public.studios studio on studio.id = sf.studio_id and studio.archived_at is null and studio.suspended_at is null
  join public.mp_catalog_skus c on c.storefront_id = sf.id
  join public.mp_official_menu_skus m on m.mp_sku_id = c.mp_sku_id
  join public.skus s on s.id = c.internal_sku_id and s.product_id = c.product_id
  where sf.id = p_storefront_id and sf.status = 'active' and m.active and c.enabled
    and m.price_minor > 0 and c.price_minor = m.price_minor
    and s.studio_id = sf.studio_id and s.owner_id = sf.owner_id
    and s.net_weight_grams = m.net_weight_grams and s.unit_label = m.unit_label
  order by m.mp_product_id, m.net_weight_grams, m.mp_sku_id
  limit 500;
$$;

-- Keep the checkout transaction, locking order and idempotency unchanged.
do $$
declare
  body text := pg_get_functiondef('public.mp_create_retail_order(jsonb)'::regprocedure);
  old_fragments text[] := array[
    $fragment$and lot.quality_status = 'released'$fragment$,
    'sum(released_bags - reserved_bags)',
    'and released_bags > reserved_bags',
    'least(v_lot.released_bags - v_lot.reserved_bags, v_need)'
  ];
  new_fragments text[] := array[
    $fragment$and lot.quality_status = 'released' and not lot.is_demo$fragment$,
    'sum(greatest(least(on_hand_bags, released_bags) - reserved_bags, 0))',
    'and least(on_hand_bags, released_bags) > reserved_bags',
    'least(least(v_lot.on_hand_bags, v_lot.released_bags) - v_lot.reserved_bags, v_need)'
  ];
begin
  for i in 1..cardinality(old_fragments) loop
    if cardinality(string_to_array(body, old_fragments[i])) <> 2 then
      raise exception 'Consumer checkout contract changed at fragment %', i;
    end if;
    body := replace(body, old_fragments[i], new_fragments[i]);
  end loop;
  execute body;
end $$;
