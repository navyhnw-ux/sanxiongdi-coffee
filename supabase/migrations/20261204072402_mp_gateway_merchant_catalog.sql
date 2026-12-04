-- Only the verified member can bind released-scoped inventory to the active shop.
create function public.mp_bind_merchant_catalog_sku(
  p_actor_id uuid,
  p_studio_id uuid,
  p_storefront_id text,
  p_mp_sku_id text,
  p_product_id text,
  p_internal_sku_id text
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_menu public.mp_official_menu_skus%rowtype;
  v_grams integer;
  v_unit text;
  v_id text;
  p_owner_id uuid;
begin
  perform public.mp_assert_merchant_write(p_studio_id,p_actor_id);
  select owner_id into p_owner_id from public.mp_storefronts
   where id=p_storefront_id and studio_id=p_studio_id and status='active' for share;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;

  select * into v_menu from public.mp_official_menu_skus where mp_sku_id = p_mp_sku_id;
  if not found then
    raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001';
  end if;

  select net_weight_grams, unit_label
    into v_grams, v_unit
    from public.skus
   where id = p_internal_sku_id
     and product_id = p_product_id
     and studio_id = p_studio_id
     and owner_id = p_owner_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_grams <> v_menu.net_weight_grams or v_unit <> v_menu.unit_label then
    raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001';
  end if;

  insert into public.mp_catalog_skus (
    id, storefront_id, mp_sku_id, product_id, internal_sku_id,
    product_name_snapshot, sku_name_snapshot, net_weight_grams, unit_label, price_minor, enabled
  ) values (
    'map_' || p_storefront_id || '_' || p_mp_sku_id,
    p_storefront_id, p_mp_sku_id, p_product_id, p_internal_sku_id,
    v_menu.product_name, v_menu.sku_name, v_menu.net_weight_grams, v_menu.unit_label, v_menu.price_minor, true
  )
  on conflict (storefront_id, mp_sku_id) do update set
    product_id = excluded.product_id,
    internal_sku_id = excluded.internal_sku_id,
    product_name_snapshot = excluded.product_name_snapshot,
    sku_name_snapshot = excluded.sku_name_snapshot,
    net_weight_grams = excluded.net_weight_grams,
    unit_label = excluded.unit_label,
    price_minor = excluded.price_minor,
    enabled = true,
    updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

create function public.mp_set_merchant_product_enabled(
  p_actor_id uuid,p_studio_id uuid,p_storefront_id text,p_product_id text,p_enabled boolean
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_enabled is null then raise exception 'INVALID_INPUT' using errcode='P0001'; end if;
  perform public.mp_assert_merchant_write(p_studio_id,p_actor_id);
  perform 1 from public.mp_storefronts
   where id=p_storefront_id and studio_id=p_studio_id and status='active' for share;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  update public.mp_catalog_skus c set enabled=p_enabled,updated_at=now()
   from public.mp_official_menu_skus m
   where c.storefront_id=p_storefront_id and c.mp_sku_id=m.mp_sku_id and m.mp_product_id=p_product_id;
  if not found then raise exception 'PRODUCT_UNAVAILABLE' using errcode='P0001'; end if;
  return true;
end;
$$;

revoke all on function public.mp_bind_merchant_catalog_sku(uuid,uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.mp_set_merchant_product_enabled(uuid,uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.mp_bind_merchant_catalog_sku(uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.mp_set_merchant_product_enabled(uuid,uuid,text,text,boolean) to service_role;
