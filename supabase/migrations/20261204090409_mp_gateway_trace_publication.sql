-- Staff approval publishes only facts selected from a completed packaging record.
create function public.mp_assert_trace_publisher(p_studio_id uuid,p_actor_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.studio_members
   where studio_id=p_studio_id and user_id=p_actor_id and status='active'
     and role in ('owner','manager') for share;
  if not found then raise exception 'FORBIDDEN' using errcode='P0001'; end if;
end;
$$;

create function public.mp_publish_batch_trace(
  p_actor_id uuid,p_studio_id uuid,p_storefront_id text,p_lot_id text,p_code_hash text
) returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  store public.mp_storefronts%rowtype;
  packed timestamptz;
  batch_code text;
  product text;
  product_count bigint;
  published timestamptz := now();
begin
  perform public.mp_assert_trace_publisher(p_studio_id,p_actor_id);
  select * into store from public.mp_storefronts
   where id=p_storefront_id and studio_id=p_studio_id and status='active' for share;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;

  select run.completed_at, lot.lot_code into packed,batch_code
   from public.finished_lots lot join public.production_runs run
     on (run.id,run.studio_id,run.owner_id)=(lot.production_run_id,lot.studio_id,lot.owner_id)
   where lot.id=p_lot_id and lot.studio_id=p_studio_id and lot.owner_id=store.owner_id
     and lot.quality_status='released' and not lot.is_demo and not run.is_demo
     and run.run_type='packaging' and run.status='completed' and run.completed_at<=now()
   for update of lot;
  if not found then raise exception 'TRACE_NOT_ELIGIBLE' using errcode='P0001'; end if;

  select min(menu.product_name),count(distinct menu.mp_product_id) into product,product_count
    from public.finished_lots lot
    join public.skus sku on (sku.id,sku.studio_id,sku.owner_id)=(lot.sku_id,lot.studio_id,lot.owner_id)
    join public.mp_catalog_skus mapping on (mapping.internal_sku_id,mapping.product_id)=(sku.id,sku.product_id)
    join public.mp_official_menu_skus menu on menu.mp_sku_id=mapping.mp_sku_id
   where lot.id=p_lot_id and mapping.storefront_id=store.id and mapping.enabled
     and sku.net_weight_grams=menu.net_weight_grams and sku.unit_label=menu.unit_label
     and mapping.price_minor=menu.price_minor;
  if product_count<>1 or length(btrim(product)) not between 1 and 120
     or length(btrim(batch_code)) not between 1 and 80 then
    raise exception 'TRACE_NOT_ELIGIBLE' using errcode='P0001';
  end if;

  if exists (select 1 from public.mp_trace_publications
    where storefront_id=store.id and finished_lot_id=p_lot_id and published_at is not null and revoked_at is null) then
    raise exception 'TRACE_ALREADY_PUBLISHED' using errcode='P0001';
  end if;
  insert into public.mp_trace_publications
    (code_hash,storefront_id,studio_id,owner_id,finished_lot_id,product_name,lot_code,packed_at,events,published_by,published_at)
  values (p_code_hash,store.id,p_studio_id,store.owner_id,p_lot_id,product,batch_code,packed,
          jsonb_build_array(jsonb_build_object('stage','packed','title','包装完成','occurredAt',packed)),
          p_actor_id,published);
  return published;
end;
$$;

create function public.mp_revoke_batch_trace(p_actor_id uuid,p_studio_id uuid,p_storefront_id text,p_lot_id text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.mp_assert_trace_publisher(p_studio_id,p_actor_id);
  update public.mp_trace_publications set revoked_at=now()
   where storefront_id=p_storefront_id and studio_id=p_studio_id and finished_lot_id=p_lot_id
     and published_at is not null and revoked_at is null;
  return true;
end;
$$;
revoke all on function public.mp_assert_trace_publisher(uuid,uuid) from public, anon, authenticated;
revoke all on function public.mp_publish_batch_trace(uuid,uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.mp_revoke_batch_trace(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.mp_assert_trace_publisher(uuid,uuid) to service_role;
grant execute on function public.mp_publish_batch_trace(uuid,uuid,text,text,text) to service_role;
grant execute on function public.mp_revoke_batch_trace(uuid,uuid,text,text) to service_role;
