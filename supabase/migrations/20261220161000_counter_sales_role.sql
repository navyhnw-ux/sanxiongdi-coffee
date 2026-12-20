-- Do not grant sales personnel the generic ledger writer or recipe role.
alter table public.studio_members drop constraint studio_members_role_check,
  add constraint studio_members_role_check check (role in ('owner','manager','roaster','sales','viewer'));
alter table public.studio_invites drop constraint studio_invites_role_check,
  add constraint studio_invites_role_check check (role in ('manager','roaster','sales','viewer'));

-- Extend only the two explicit lower-role lists in each existing invite RPC.
-- Abort on unexpected schema drift instead of replacing an unknown body.
do $$
declare f regprocedure; body text; old_list text:='''roaster'',''viewer''';
begin
  foreach f in array array['private.write_studio_invite_v3(text,uuid,uuid,text,text,text)'::regprocedure,
    'private.respond_to_studio_invite(text,boolean)'::regprocedure] loop
    body:=pg_get_functiondef(f);
    if cardinality(string_to_array(body,old_list))<>3 then raise exception 'INVITE_CONTRACT_DRIFT'; end if;
    execute replace(body,old_list,'''roaster'',''sales'',''viewer''');
  end loop;
end $$;

-- A sales operator gets only the released balance projection below. Never
-- expose recipe/cost inputs through the otherwise broad membership SELECT.
do $$
declare t text;
begin
  foreach t in array array['finished_lots','production_runs','production_inputs','production_outputs',
    'inventory_document_lines','packaging_materials','cost_entries','audit_logs','customers','recipes',
    'roast_batches','roast_batch_inputs','roast_batch_events','roast_files','curve_analysis_runs'] loop
    execute format('create policy sales_read_scope on public.%I as restrictive for select to authenticated using (not private.has_studio_role(studio_id,array[''sales'']))',t);
  end loop;
end $$;

create function private.counter_catalog_v12(p_studio_id uuid)
returns table(mp_id text,product_id text,sku_id text,price integer,grams integer,unit text)
language sql stable security definer set search_path='' as $$
  select c.mp_sku_id,min(c.product_id),min(c.internal_sku_id),min(c.price_minor)::integer,
    min(c.net_weight_grams)::integer,min(c.unit_label)
  from public.mp_storefronts s join public.mp_catalog_skus c on c.storefront_id=s.id
  join public.mp_official_menu_skus m on m.mp_sku_id=c.mp_sku_id and m.active
    and m.price_minor=c.price_minor and m.net_weight_grams=c.net_weight_grams and m.unit_label=c.unit_label
  join public.skus k on k.id=c.internal_sku_id and k.product_id=c.product_id
    and k.studio_id=s.studio_id and k.owner_id=s.owner_id and k.net_weight_grams=c.net_weight_grams and k.unit_label=c.unit_label
  where s.studio_id=p_studio_id and c.enabled and c.price_minor>0
  group by c.mp_sku_id having count(distinct c.internal_sku_id)=1
$$;
create function public.counter_snapshot_v12(p_studio_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.has_studio_role(p_studio_id,array['owner','manager','roaster','sales'])
    or not private.studio_has_capability(p_studio_id,'counter') then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  return jsonb_build_object('studioId',p_studio_id,
    'customers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'isDemo',false) order by name)
      from public.customers where studio_id=p_studio_id and not is_demo),'[]'::jsonb),
    'lots',coalesce((select jsonb_agg(jsonb_build_object('id',id,'lotCode',lot_code,'skuId',sku_id,
      'availableBags',least(on_hand_bags,released_bags)-reserved_bags,'isDemo',false) order by created_at)
      from public.finished_lots where studio_id=p_studio_id and not is_demo and quality_status='released'
        and least(on_hand_bags,released_bags)>reserved_bags),'[]'::jsonb),
    'mappings',coalesce((select jsonb_object_agg(mp_id,jsonb_build_object('mpSkuId',mp_id,'internalSkuId',sku_id,
      'internalProductId',product_id,'priceMinor',price,'netWeightGrams',grams,'unitLabel',unit,'mapped',true))
      from private.counter_catalog_v12(p_studio_id)),'{}'::jsonb),
    'today', (select jsonb_build_object('orders',count(distinct o.id),'bags',coalesce(sum(i.shipped_bags),0),
      'salesMinor',coalesce(sum(i.shipped_bags::bigint*i.unit_price_minor),0))
      from public.orders o join public.order_items i on i.order_id=o.id and i.studio_id=o.studio_id
      where o.studio_id=p_studio_id and not o.is_demo and o.status='completed'
        and (o.created_at at time zone 'Asia/Shanghai')::date=(statement_timestamp() at time zone 'Asia/Shanghai')::date));
end $$;
revoke all on function private.counter_catalog_v12(uuid),public.counter_snapshot_v12(uuid) from public,anon,authenticated;
grant execute on function public.counter_snapshot_v12(uuid) to authenticated;

create table private.counter_sales_orders (
  studio_id uuid not null references public.studios(id) on delete cascade,
  order_id text primary key references public.orders(id) on delete cascade
);
alter table private.counter_sales_orders enable row level security;
revoke all on private.counter_sales_orders from public,anon,authenticated;
create function private.require_counter_operator_v12(p_studio uuid,p_op text,p_payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.has_studio_role(p_studio,array['sales']) then
    perform private.r82_require_writer(p_studio);
    return;
  end if;
  if p_op is null or p_op not in ('create_order_draft','counter_reserve','counter_confirm','counter_ship')
    or not private.studio_has_capability(p_studio,'counter') then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  if coalesce((p_payload->>'isDemo')::boolean,false) or
      (p_op='counter_reserve' and not exists(select from public.finished_lots where studio_id=p_studio
        and id=p_payload->>'finishedLotId' and not is_demo)) then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  if p_op='create_order_draft' then
    if not exists (
      select from public.customers where studio_id=p_studio and id=p_payload->>'customerId' and not is_demo)
      or exists(select from jsonb_array_elements(p_payload->'items') x
        where not exists(select from private.counter_catalog_v12(p_studio) c
          where c.sku_id=x->>'skuId' and c.price::text=x->>'unitPriceMinor')) then
      raise exception 'FORBIDDEN' using errcode='42501';
    end if;
  elsif not exists(select from public.orders o where o.id=p_payload->>'orderId' and o.studio_id=p_studio
    and not o.is_demo and exists(select from private.counter_sales_orders a where a.studio_id=p_studio and a.order_id=o.id)) then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
end $$;
revoke all on function private.require_counter_operator_v12(uuid,text,jsonb) from public,anon,authenticated;

create function private.record_sales_order_v12() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if private.has_studio_role(new.studio_id,array['sales']) then
    insert into private.counter_sales_orders values(new.studio_id,new.id);
  end if;
  return new;
end $$;
revoke all on function private.record_sales_order_v12() from public,anon,authenticated;
create trigger record_sales_order after insert on public.orders for each row execute function private.record_sales_order_v12();

-- Retain the original order transaction, row locks and idempotency receipts.
do $$
declare f regprocedure; body text; needle text:='perform private.r82_require_writer(p_studio_id);';
begin
  foreach f in array array['public.r82_create_order_draft(uuid,jsonb)'::regprocedure,
    'private.counter_order_write(uuid,text,jsonb)'::regprocedure] loop
    body:=pg_get_functiondef(f);
    if cardinality(string_to_array(body,needle))<>2 then raise exception 'COUNTER_CONTRACT_DRIFT'; end if;
    execute replace(body,needle,'perform private.require_counter_operator_v12(p_studio_id,' ||
      case when f='public.r82_create_order_draft(uuid,jsonb)'::regprocedure then '''create_order_draft''' else 'p_operation' end ||
      ',p_payload);');
  end loop;
end $$;
