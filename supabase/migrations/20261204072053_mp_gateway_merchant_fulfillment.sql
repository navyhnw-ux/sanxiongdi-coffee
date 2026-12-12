-- Merchant mutations re-check active Workspace membership inside the inventory transaction.
create function public.mp_assert_merchant_write(p_studio_id uuid, p_actor_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.studio_members
   where studio_id=p_studio_id and user_id=p_actor_id and status='active'
     and role in ('owner','manager','roaster') for share;
  if not found then raise exception 'FORBIDDEN' using errcode='P0001'; end if;
end;
$$;

create function public.mp_confirm_merchant_order(p_studio_id uuid,p_actor_id uuid,p_order_id text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_status text;
begin
  perform public.mp_assert_merchant_write(p_studio_id,p_actor_id);
  select o.status into current_status from public.mp_orders o
  join public.mp_storefronts sf on sf.id=o.storefront_id and sf.studio_id=o.studio_id and sf.owner_id=o.owner_id
  where o.id=p_order_id and o.studio_id=p_studio_id and sf.status='active'
  for update of o;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  if current_status='confirmed' then return true; end if;
  if current_status<>'awaiting_confirmation' then raise exception 'CONFLICT' using errcode='P0001'; end if;
  update public.mp_orders set status='confirmed',confirmed_at=now(),updated_at=now() where id=p_order_id;
  return true;
end;
$$;

create function public.mp_ship_merchant_order(p_actor_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_studio uuid := (p_payload->>'studioId')::uuid;
  v_owner uuid;
  v_order text := p_payload->>'orderId';
  v_key text := p_payload->>'idempotencyKey';
  v_hash text := p_payload->>'requestHash';
  v_carrier text := btrim(p_payload->>'carrierName');
  v_tracking text := btrim(p_payload->>'trackingNumber');
  v_scope text;
  v_prev_hash text;
  v_prev_ship text;
  v_status text;
  v_ship text;
  v_duplicate_reservations integer;
  v_line jsonb;
  v_res record;
  v_lot record;
  v_qty integer;
  v_ordered integer;
  v_shipped integer;
begin
  if v_carrier is null or v_carrier = '' or v_tracking is null or v_tracking = ''
     or v_key is null or length(v_key) < 8 or length(v_key) > 128
     or v_hash is null or length(v_hash) <> 64 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_payload ? 'lines' and (
    jsonb_typeof(p_payload->'lines') is distinct from 'array'
    or jsonb_array_length(p_payload->'lines') = 0
    or jsonb_array_length(p_payload->'lines') > 100
  ) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_payload ? 'lines' then
    select count(*) into v_duplicate_reservations from (
      select value->>'reservationId'
        from jsonb_array_elements(p_payload->'lines')
       group by value->>'reservationId' having count(*) > 1
    ) duplicates;
    if v_duplicate_reservations > 0 then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
  end if;
  v_scope := v_studio::text || ':merchant:order.ship:' || v_order || ':' || v_key;

  perform public.mp_assert_merchant_write(v_studio, p_actor_id);
  select o.status, o.owner_id into v_status, v_owner
    from public.mp_orders o
    join public.mp_storefronts sf on sf.id=o.storefront_id and sf.studio_id=o.studio_id and sf.owner_id=o.owner_id
   where o.id = v_order and o.studio_id = v_studio and sf.status='active'
   for update of o;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select request_hash, shipment_id into v_prev_hash, v_prev_ship
    from public.mp_idempotency where scope_key = v_scope;
  if found then
    if v_prev_hash is distinct from v_hash then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ok', true, 'shipmentId', v_prev_ship, 'idempotent', true);
  end if;

  if v_status not in ('confirmed', 'preparing', 'partially_shipped') then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_ship := 'shp_' || replace(gen_random_uuid()::text, '-', '');
  insert into public.mp_shipments (
    id, studio_id, owner_id, order_id, code, carrier_name, tracking_number, status, idempotency_key, shipped_at
  ) values (
    v_ship, v_studio, v_owner, v_order,
    'MS' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
    v_carrier, v_tracking, 'shipped', v_key, now()
  );

  if p_payload->'lines' is null or jsonb_typeof(p_payload->'lines') = 'null' then
    for v_res in
      select * from public.mp_order_reservations
       where order_id = v_order and status in ('active', 'partially_fulfilled')
       order by finished_lot_id, id
       for update
    loop
      v_qty := v_res.quantity_bags - v_res.fulfilled_bags;
      if v_qty <= 0 then continue; end if;
      select * into v_lot from public.finished_lots
       where id = v_res.finished_lot_id and studio_id = v_studio and owner_id = v_owner
       for update;
      if not found then
        raise exception 'STOCK_INVARIANT_VIOLATION' using errcode = 'P0001';
      end if;
      update public.finished_lots
         set on_hand_bags = on_hand_bags - v_qty,
             released_bags = released_bags - v_qty,
             reserved_bags = reserved_bags - v_qty,
             updated_at = now()
       where id = v_lot.id
         and on_hand_bags >= v_qty and released_bags >= v_qty and reserved_bags >= v_qty;
      if not found then
        raise exception 'STOCK_INVARIANT_VIOLATION' using errcode = 'P0001';
      end if;
      update public.mp_order_reservations
         set fulfilled_bags = fulfilled_bags + v_qty,
             status = case when fulfilled_bags + v_qty >= quantity_bags then 'fulfilled' else 'partially_fulfilled' end,
             updated_at = now()
       where id = v_res.id;
      insert into public.mp_shipment_lines (id, shipment_id, order_item_id, reservation_id, finished_lot_id, quantity_bags)
      values ('sln_' || replace(gen_random_uuid()::text, '-', ''), v_ship, v_res.order_item_id, v_res.id, v_res.finished_lot_id, v_qty);
      insert into public.finished_lot_movements (
        id, owner_id, studio_id, finished_lot_id, movement_type, direction, quantity_bags,
        quality_status, balance_after_on_hand, balance_after_reserved, reference_type, reference_id
      ) values (
        'mov_' || replace(gen_random_uuid()::text, '-', ''), v_owner, v_studio, v_lot.id, 'shipment', 'out', v_qty,
        'released', v_lot.on_hand_bags - v_qty, v_lot.reserved_bags - v_qty, 'mp_shipment', v_ship
      );
    end loop;
  else
    for v_line in
      select line.value from jsonb_array_elements(p_payload->'lines') line
      left join public.mp_order_reservations r
        on r.id=line.value->>'reservationId' and r.order_id=v_order and r.studio_id=v_studio
      order by r.finished_lot_id, r.id
    loop
      v_qty := (v_line->>'quantityBags')::integer;
      select * into v_res from public.mp_order_reservations
       where id = v_line->>'reservationId' and order_id = v_order and studio_id = v_studio
       for update;
      if not found or v_qty is null or v_qty <= 0 or v_qty > v_res.quantity_bags - v_res.fulfilled_bags then
        raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
      end if;
      select * into v_lot from public.finished_lots
       where id = v_res.finished_lot_id and studio_id = v_studio and owner_id = v_owner
       for update;
      if not found then
        raise exception 'STOCK_INVARIANT_VIOLATION' using errcode = 'P0001';
      end if;
      update public.finished_lots
         set on_hand_bags = on_hand_bags - v_qty,
             released_bags = released_bags - v_qty,
             reserved_bags = reserved_bags - v_qty,
             updated_at = now()
       where id = v_lot.id
         and on_hand_bags >= v_qty and released_bags >= v_qty and reserved_bags >= v_qty;
      if not found then
        raise exception 'STOCK_INVARIANT_VIOLATION' using errcode = 'P0001';
      end if;
      update public.mp_order_reservations
         set fulfilled_bags = fulfilled_bags + v_qty,
             status = case when fulfilled_bags + v_qty >= quantity_bags then 'fulfilled' else 'partially_fulfilled' end,
             updated_at = now()
       where id = v_res.id;
      insert into public.mp_shipment_lines (id, shipment_id, order_item_id, reservation_id, finished_lot_id, quantity_bags)
      values ('sln_' || replace(gen_random_uuid()::text, '-', ''), v_ship, v_res.order_item_id, v_res.id, v_res.finished_lot_id, v_qty);
      insert into public.finished_lot_movements (
        id, owner_id, studio_id, finished_lot_id, movement_type, direction, quantity_bags,
        quality_status, balance_after_on_hand, balance_after_reserved, reference_type, reference_id
      ) values (
        'mov_' || replace(gen_random_uuid()::text, '-', ''), v_owner, v_studio, v_lot.id, 'shipment', 'out', v_qty,
        'released', v_lot.on_hand_bags - v_qty, v_lot.reserved_bags - v_qty, 'mp_shipment', v_ship
      );
    end loop;
  end if;

  if not exists (select 1 from public.mp_shipment_lines where shipment_id=v_ship) then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;
  select coalesce(sum(quantity_bags), 0) into v_ordered from public.mp_order_items where order_id = v_order;
  select coalesce(sum(fulfilled_bags), 0) into v_shipped from public.mp_order_reservations where order_id = v_order;
  update public.mp_orders
     set status = case
           when v_shipped <= 0 then status
           when v_shipped < v_ordered then 'partially_shipped'
           else 'shipped'
         end,
         shipped_at = coalesce(shipped_at, now()),
         updated_at = now()
   where id = v_order;
  insert into public.mp_shipment_events (id, shipment_id, status)
  values ('evt_' || replace(gen_random_uuid()::text, '-', ''), v_ship, 'shipped');
  insert into public.mp_idempotency (scope_key, request_hash, order_id, shipment_id)
  values (v_scope, v_hash, v_order, v_ship);
  return jsonb_build_object('ok', true, 'shipmentId', v_ship, 'idempotent', false, 'paymentStatus', 'offline_pending');
end;
$$;

revoke all on function public.mp_assert_merchant_write(uuid,uuid) from public, anon, authenticated;
revoke all on function public.mp_confirm_merchant_order(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.mp_ship_merchant_order(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.mp_assert_merchant_write(uuid,uuid) to service_role;
grant execute on function public.mp_confirm_merchant_order(uuid,uuid,text) to service_role;
grant execute on function public.mp_ship_merchant_order(uuid,jsonb) to service_role;
