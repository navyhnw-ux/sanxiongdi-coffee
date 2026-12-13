-- Counter and storefront share the finished-lot row lock and reservation balance.
create function private.counter_order_write(p_studio_id uuid, p_operation text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  i public.order_items;
  l public.finished_lots;
  r public.finished_lot_reservations;
  line jsonb;
  receipt jsonb;
  result jsonb;
  v_id text := pg_catalog.gen_random_uuid()::text;
  v_key text := p_payload->>'idempotencyKey';
  v_hash text := encode(sha256(convert_to((p_payload - 'ownerId' - 'replayOnly')::text, 'UTF8')), 'hex');
  v_qty integer;
  v_pos integer := 0;
  v_needed bigint;
  v_time timestamptz := statement_timestamp();
begin
  perform private.r82_require_writer(p_studio_id);
  if p_operation in ('counter_reserve', 'counter_ship') then
    if coalesce(v_key,'') !~ '^[A-Za-z0-9._:-]{1,128}$' then raise exception 'INVALID_INPUT'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_studio_id::text || ':' || p_operation || ':' || v_key, 0));
    receipt := private.r82_idempotent_get(p_studio_id, p_operation, v_key);
    if receipt is not null then
      if receipt->>'hash' is distinct from v_hash then raise exception 'CONFLICT_IDEMPOTENCY_KEY'; end if;
      return receipt->'result';
    end if;
  end if;

  select * into o from public.orders
    where studio_id = p_studio_id and id = p_payload->>'orderId' for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  case p_operation
  when 'counter_confirm' then
    if o.status <> 'draft' then raise exception 'CONFLICT'; end if;
    update public.orders set status = 'confirmed', confirmed_at = v_time, updated_at = v_time
      where id = o.id returning * into o;
  when 'counter_cancel' then
    if o.status in ('cancelled','completed') then raise exception 'CONFLICT'; end if;
    for r in select * from public.finished_lot_reservations where studio_id = p_studio_id
        and order_id = o.id and status = 'active' order by finished_lot_id, id for update
    loop
      v_qty := r.quantity_bags - r.fulfilled_bags;
      if v_qty > 0 then
        update public.finished_lots set reserved_bags = reserved_bags - v_qty, updated_at = v_time
          where id = r.finished_lot_id and studio_id = p_studio_id and reserved_bags >= v_qty returning * into l;
        if not found then raise exception 'CONFLICT_STOCK_INVARIANT'; end if;
        perform private.counter_lot_movement(l, 'reservation_release', 'in', v_qty, 'order', o.id);
      end if;
      update public.finished_lot_reservations set status = 'released', updated_at = v_time where id = r.id;
    end loop;
    update public.orders set status = 'cancelled', cancelled_at = v_time, updated_at = v_time
      where id = o.id returning * into o;
  when 'counter_reserve' then
    -- Preserve receipts created before this migration and support lookup-only loss recovery.
    select * into r from public.finished_lot_reservations where studio_id = p_studio_id
      and owner_id = o.owner_id and idempotency_key = v_key;
    if found then
      if r.order_id <> o.id or r.order_item_id is distinct from p_payload->>'orderItemId'
          or r.finished_lot_id is distinct from p_payload->>'finishedLotId'
          or r.quantity_bags::text is distinct from p_payload->>'quantityBags' then
        raise exception 'CONFLICT_IDEMPOTENCY_KEY';
      end if;
      return jsonb_build_object('reservationId', r.id);
    end if;
    if p_payload->>'replayOnly' = 'true' or o.status not in ('confirmed','partially_shipped') then
      raise exception 'CONFLICT';
    end if;
    if coalesce(p_payload->>'quantityBags','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'INVALID_INPUT'; end if;
    v_qty := (p_payload->>'quantityBags')::integer;
    select * into i from public.order_items where studio_id = p_studio_id and order_id = o.id
      and id = p_payload->>'orderItemId';
    if not found then raise exception 'NOT_FOUND'; end if;
    select i.quantity_bags - i.shipped_bags - coalesce(sum(quantity_bags - fulfilled_bags),0) into v_needed
      from public.finished_lot_reservations where studio_id = p_studio_id and order_item_id = i.id and status = 'active';
    if v_qty > v_needed then raise exception 'INVALID_INPUT'; end if;
    update public.finished_lots set reserved_bags = reserved_bags + v_qty, updated_at = v_time
      where studio_id = p_studio_id and id = p_payload->>'finishedLotId'
        and owner_id = o.owner_id and sku_id = i.sku_id
        and quality_status = 'released' and released_bags - reserved_bags >= v_qty returning * into l;
    if not found then raise exception 'INSUFFICIENT_STOCK'; end if;
    insert into public.finished_lot_reservations
      (id, studio_id, owner_id, order_id, order_item_id, finished_lot_id, quantity_bags, idempotency_key)
    values (v_id, p_studio_id, o.owner_id, o.id, i.id, l.id, v_qty, v_key);
    perform private.counter_lot_movement(l, 'reservation', 'out', v_qty, 'order', o.id);
    result := jsonb_build_object('reservationId', v_id);
  when 'counter_ship' then
    select id into r.id from public.shipments where studio_id = p_studio_id and order_id = o.id and idempotency_key = v_key;
    if found then return jsonb_build_object('shipmentId', r.id, 'orderStatus', o.status); end if;
    if o.status not in ('confirmed','partially_shipped') then raise exception 'CONFLICT'; end if;
    if jsonb_typeof(p_payload->'lines') is distinct from 'array' then raise exception 'INVALID_INPUT'; end if;
    if jsonb_array_length(p_payload->'lines') not between 1 and 100 then raise exception 'INVALID_INPUT'; end if;
    perform 1 from public.finished_lots where studio_id = p_studio_id and id in
      (select value->>'finishedLotId' from jsonb_array_elements(p_payload->'lines')) order by id for update;
    insert into public.shipments(id, studio_id, owner_id, order_id, code, status, idempotency_key, notes, is_demo, posted_at)
    values (v_id, p_studio_id, o.owner_id, o.id, 'SH-' || v_id, 'posted', v_key,
      p_payload->>'notes', coalesce((p_payload->>'isDemo')::boolean, false), v_time);
    for line in select value from jsonb_array_elements(p_payload->'lines')
    loop
      if coalesce(line->>'quantityBags','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'INVALID_INPUT'; end if;
      v_qty := (line->>'quantityBags')::integer;
      select * into r from public.finished_lot_reservations where studio_id = p_studio_id and order_id = o.id
        and id = line->>'reservationId' and order_item_id = line->>'orderItemId'
        and finished_lot_id = line->>'finishedLotId' and status = 'active';
      if not found or r.quantity_bags - r.fulfilled_bags < v_qty then raise exception 'CONFLICT'; end if;
      update public.finished_lots set on_hand_bags = on_hand_bags - v_qty, released_bags = released_bags - v_qty,
        reserved_bags = reserved_bags - v_qty, updated_at = v_time
        where studio_id = p_studio_id and id = r.finished_lot_id and quality_status = 'released'
          and least(on_hand_bags, released_bags, reserved_bags) >= v_qty returning * into l;
      if not found then raise exception 'INSUFFICIENT_STOCK'; end if;
      update public.finished_lot_reservations set fulfilled_bags = fulfilled_bags + v_qty, updated_at = v_time,
        status = case when fulfilled_bags + v_qty = quantity_bags then 'fulfilled' else 'active' end where id = r.id;
      update public.order_items set shipped_bags = shipped_bags + v_qty where id = r.order_item_id and studio_id = p_studio_id;
      v_pos := v_pos + 1;
      insert into public.shipment_lines(id, studio_id, shipment_id, line_no, order_item_id, finished_lot_id, reservation_id, quantity_bags)
      values (pg_catalog.gen_random_uuid()::text, p_studio_id, v_id, v_pos, r.order_item_id, l.id, r.id, v_qty);
      perform private.counter_lot_movement(l, 'shipment', 'out', v_qty, 'shipment', v_id);
    end loop;
    update public.orders set status = case when exists (select 1 from public.order_items
      where studio_id = p_studio_id and order_id = o.id and shipped_bags < quantity_bags)
      then 'partially_shipped' else 'completed' end, updated_at = v_time
      where id = o.id returning * into o;
    result := jsonb_build_object('shipmentId', v_id, 'orderStatus', o.status);
  else raise exception 'INVALID_INPUT';
  end case;

  if result is null then
    result := jsonb_build_object('id',o.id,'code',o.code,'customerId',o.customer_id,'status',o.status,
      'deliveryDate',o.delivery_date,'notes',o.notes,'isDemo',o.is_demo,'confirmedAt',o.confirmed_at,'createdAt',o.created_at);
  end if;
  insert into public.audit_logs (id,studio_id,owner_id,action,entity_type,entity_id,details_json)
  values (pg_catalog.gen_random_uuid()::text,p_studio_id,o.owner_id,
    case p_operation when 'counter_confirm' then 'order.confirm' when 'counter_cancel' then 'order.cancel'
      when 'counter_reserve' then 'order.reserve' else 'shipment.post' end,
    'order',o.id,jsonb_build_object('actorId',auth.uid(),'status',o.status));
  if v_key is not null and p_operation in ('counter_reserve','counter_ship') then
    perform private.r82_idempotent_put(p_studio_id,p_operation,v_key,jsonb_build_object('hash',v_hash,'result',result));
  end if;
  return result;
end;
$$;

create function private.counter_lot_movement(l public.finished_lots, kind text, direction text, quantity integer,
  ref_kind text, ref_id text) returns void language sql set search_path = '' as $$
  insert into public.finished_lot_movements
    (id,studio_id,owner_id,finished_lot_id,movement_type,direction,quantity_bags,quality_status,
     balance_after_on_hand,balance_after_reserved,reference_type,reference_id)
  values (pg_catalog.gen_random_uuid()::text,l.studio_id,l.owner_id,l.id,kind,direction,quantity,l.quality_status,
    l.on_hand_bags,l.reserved_bags,ref_kind,ref_id);
$$;
revoke all on function private.counter_lot_movement(public.finished_lots,text,text,integer,text,text) from public, anon, authenticated;
revoke all on function private.counter_order_write(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function private.counter_order_write(uuid,text,jsonb) to authenticated;

create or replace function public.r82_counter_confirm(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.counter_order_write(p_studio_id,'counter_confirm',p_payload);
$$;
create or replace function public.r82_counter_cancel(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.counter_order_write(p_studio_id,'counter_cancel',p_payload);
$$;
create or replace function public.r82_counter_reserve(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.counter_order_write(p_studio_id,'counter_reserve',p_payload);
$$;
create or replace function public.r82_counter_ship(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.counter_order_write(p_studio_id,'counter_ship',p_payload);
$$;
revoke all on function public.r82_counter_confirm(uuid,jsonb), public.r82_counter_cancel(uuid,jsonb),
  public.r82_counter_reserve(uuid,jsonb), public.r82_counter_ship(uuid,jsonb),
  public.r82_reserve_finished(uuid,jsonb), public.r82_post_shipment(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.r82_counter_confirm(uuid,jsonb), public.r82_counter_cancel(uuid,jsonb),
  public.r82_counter_reserve(uuid,jsonb), public.r82_counter_ship(uuid,jsonb) to authenticated;
