-- Consumer checkout operations. The trusted gateway verifies session ownership before invoking these.
create or replace function public.mp_write_customer_address(
  p_op text,
  p_account_id text,
  p_address_id text,
  p_name text,
  p_phone text,
  p_province text,
  p_city text,
  p_district text,
  p_detail text,
  p_is_default boolean,
  p_idempotency_key text,
  p_request_hash text
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_scope text := p_account_id || ':' || p_op || ':' || p_address_id || ':' || p_idempotency_key;
  v_existing text;
  v_hash text;
  v_make_default boolean;
begin
  if p_op is null or p_op not in ('create', 'update', 'delete')
     or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
     or p_request_hash is null or length(p_request_hash) <> 64 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  perform 1
    from public.mp_customer_accounts
   where id = p_account_id
     and disabled_at is null
   for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select request_hash, address_id
    into v_hash, v_existing
    from public.mp_idempotency
   where scope_key = v_scope;
  if found then
    if v_hash is distinct from p_request_hash then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    return coalesce(v_existing, p_address_id);
  end if;

  if p_op = 'delete' then
    delete from public.mp_customer_addresses
     where id = p_address_id
       and account_id = p_account_id;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0002';
    end if;
    if not exists (
      select 1 from public.mp_customer_addresses
       where account_id = p_account_id and is_default
    ) then
      update public.mp_customer_addresses
         set is_default = true
       where id = (
         select id from public.mp_customer_addresses
          where account_id = p_account_id
          order by created_at, id
          limit 1
       );
    end if;
  else
    if p_phone is null or p_phone !~ '^1[0-9]{10}$' then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    v_make_default := coalesce(p_is_default, false)
      or not exists (
        select 1 from public.mp_customer_addresses
         where account_id = p_account_id and is_default and id is distinct from p_address_id
      );
    if v_make_default then
      update public.mp_customer_addresses
         set is_default = false
       where account_id = p_account_id
         and id is distinct from p_address_id
         and is_default;
    end if;
    if p_op = 'create' then
      insert into public.mp_customer_addresses (
        id, account_id, name, phone, province, city, district, detail, is_default
      ) values (
        p_address_id, p_account_id, p_name, p_phone, p_province, p_city, p_district, p_detail, v_make_default
      );
    else
      update public.mp_customer_addresses
         set name = p_name,
             phone = p_phone,
             province = p_province,
             city = p_city,
             district = p_district,
             detail = p_detail,
             is_default = v_make_default
       where id = p_address_id
         and account_id = p_account_id;
      if not found then
        raise exception 'NOT_FOUND' using errcode = 'P0002';
      end if;
    end if;
  end if;

  insert into public.mp_idempotency (scope_key, request_hash, address_id)
  values (v_scope, p_request_hash, case when p_op = 'delete' then null else p_address_id end);
  return p_address_id;
end;
$$;

create or replace function public.mp_create_retail_order(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_studio uuid := (p_payload->>'studioId')::uuid;
  v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_store text := p_payload->>'storefrontId';
  v_account text := p_payload->>'accountId';
  v_address text := p_payload->>'addressId';
  v_note text := coalesce(p_payload->>'buyerNote', '');
  v_expected integer := (p_payload->>'expectedTotalMinor')::integer;
  v_key text := p_payload->>'idempotencyKey';
  v_hash text := p_payload->>'requestHash';
  v_scope text;
  v_prev_hash text;
  v_prev_order text;
  v_order text;
  v_subtotal integer := 0;
  v_line jsonb;
  v_qty integer;
  v_price integer;
  v_map_id text;
  v_internal text;
  v_product text;
  v_name text;
  v_sku_name text;
  v_grams integer;
  v_item text;
  v_line_no integer := 0;
  v_need integer;
  v_take integer;
  v_lot record;
  v_now timestamptz := now();
  v_store_status text;
  v_mapping_count integer;
  v_locked_lot_ids text[];
begin
  if v_key is null or length(v_key) < 8 or length(v_key) > 128
     or v_hash is null or length(v_hash) <> 64
     or v_address is null
     or jsonb_typeof(p_payload->'lines') is distinct from 'array'
     or jsonb_array_length(p_payload->'lines') = 0
     or jsonb_array_length(p_payload->'lines') > 50 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  v_scope := v_studio::text || ':' || v_account || ':order.create:' || v_key;

  select status into v_store_status
    from public.mp_storefronts
   where id = v_store and studio_id = v_studio and owner_id = v_owner
   for share;
  if not found or v_store_status <> 'active' then
    raise exception 'STORE_UNAVAILABLE' using errcode = 'P0001';
  end if;

  perform 1 from public.mp_customer_accounts
   where id = v_account and studio_id = v_studio and owner_id = v_owner
     and storefront_id = v_store and disabled_at is null
   for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select request_hash, order_id into v_prev_hash, v_prev_order
    from public.mp_idempotency where scope_key = v_scope;
  if found then
    if v_prev_hash is distinct from v_hash then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ok', true, 'orderId', v_prev_order, 'idempotent', true, 'paymentStatus', 'offline_pending');
  end if;

  if not exists (
    select 1 from public.mp_customer_addresses
     where id = v_address and account_id = v_account
  ) then
    raise exception 'ADDRESS_REQUIRED' using errcode = 'P0001';
  end if;

  -- Keep the selected mappings stable from quote validation through reservation.
  perform 1
    from public.mp_catalog_skus c
    join public.skus s on s.id = c.internal_sku_id
   where c.storefront_id = v_store
     and c.enabled
     and s.product_id = c.product_id
     and s.studio_id = v_studio
     and s.owner_id = v_owner
     and c.mp_sku_id in (select value->>'mpSkuId' from jsonb_array_elements(p_payload->'lines'))
   order by c.id
   for share of c, s;
  get diagnostics v_mapping_count = row_count;
  if v_mapping_count <> (
    select count(distinct value->>'mpSkuId') from jsonb_array_elements(p_payload->'lines')
  ) then
    raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001';
  end if;

  -- Lock matching lots in one order across carts, independent of the order of their lines.
  v_locked_lot_ids := array(
    select lot.id
    from public.finished_lots lot
    where lot.studio_id = v_studio
      and lot.owner_id = v_owner
      and lot.quality_status = 'released'
      and exists (
        select 1
          from jsonb_array_elements(p_payload->'lines') line
          join public.mp_catalog_skus c
            on c.mp_sku_id = line.value->>'mpSkuId'
         where c.storefront_id = v_store
           and c.enabled
           and c.internal_sku_id = lot.sku_id
      )
    order by lot.id
    for update of lot
  );

  for v_line in select value from jsonb_array_elements(p_payload->'lines')
  loop
    v_qty := (v_line->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    select c.id, c.internal_sku_id, m.price_minor, m.mp_product_id, m.product_name, m.sku_name, m.net_weight_grams
      into v_map_id, v_internal, v_price, v_product, v_name, v_sku_name, v_grams
      from public.mp_catalog_skus c
      join public.mp_official_menu_skus m on m.mp_sku_id = c.mp_sku_id
      join public.skus s on s.id = c.internal_sku_id
     where c.storefront_id = v_store
       and c.mp_sku_id = v_line->>'mpSkuId'
       and c.enabled
       and c.price_minor = m.price_minor
       and s.product_id = c.product_id
       and s.studio_id = v_studio
       and s.owner_id = v_owner;
    if not found then
      raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001';
    end if;
    if coalesce((
      select sum(released_bags - reserved_bags)
        from public.finished_lots
       where id = any(v_locked_lot_ids)
         and studio_id = v_studio and owner_id = v_owner and sku_id = v_internal and quality_status = 'released'
    ), 0) < v_qty then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

  if v_expected is distinct from v_subtotal then
    raise exception 'PRICE_CHANGED' using errcode = 'P0001';
  end if;

  v_order := 'ord_' || replace(gen_random_uuid()::text, '-', '');
  insert into public.mp_orders (
    id, studio_id, owner_id, storefront_id, customer_account_id, code, status,
    payment_status, shipping_address_snapshot, buyer_note, subtotal_minor, shipping_fee_minor, total_minor
  )
  select v_order, v_studio, v_owner, v_store, v_account,
         'MP' || to_char(v_now, 'YYYYMMDD') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
         'awaiting_confirmation', 'offline_pending',
         jsonb_build_object(
           'name', a.name, 'phone', a.phone, 'province', a.province,
           'city', a.city, 'district', a.district, 'detail', a.detail
         ), v_note, v_subtotal, 0, v_subtotal
    from public.mp_customer_addresses a
   where a.id = v_address and a.account_id = v_account;

  for v_line in select value from jsonb_array_elements(p_payload->'lines')
  loop
    v_line_no := v_line_no + 1;
    v_qty := (v_line->>'quantity')::integer;
    select c.id, c.internal_sku_id, m.price_minor, m.mp_product_id, m.product_name, m.sku_name, m.net_weight_grams
      into v_map_id, v_internal, v_price, v_product, v_name, v_sku_name, v_grams
      from public.mp_catalog_skus c
      join public.mp_official_menu_skus m on m.mp_sku_id = c.mp_sku_id
      join public.skus s on s.id = c.internal_sku_id
     where c.storefront_id = v_store and c.mp_sku_id = v_line->>'mpSkuId' and c.enabled
       and c.price_minor = m.price_minor and s.product_id = c.product_id
       and s.studio_id = v_studio and s.owner_id = v_owner;
    v_item := 'item_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.mp_order_items (
      id, order_id, line_no, mp_catalog_sku_id, internal_sku_id, mp_sku_id_snapshot,
      product_id_snapshot, product_name_snapshot, sku_name_snapshot, net_weight_grams,
      quantity_bags, unit_price_minor, line_total_minor
    ) values (
      v_item, v_order, v_line_no, v_map_id, v_internal, v_line->>'mpSkuId',
      v_product, v_name, v_sku_name, v_grams, v_qty, v_price, v_price * v_qty
    );
    v_need := v_qty;
    for v_lot in
      select *
        from public.finished_lots
       where id = any(v_locked_lot_ids)
         and studio_id = v_studio and owner_id = v_owner and sku_id = v_internal and quality_status = 'released'
         and released_bags > reserved_bags
       order by created_at, id
    loop
      exit when v_need = 0;
      v_take := least(v_lot.released_bags - v_lot.reserved_bags, v_need);
      update public.finished_lots
         set reserved_bags = reserved_bags + v_take, updated_at = v_now
       where id = v_lot.id;
      insert into public.mp_order_reservations (
        id, studio_id, order_id, order_item_id, finished_lot_id, quantity_bags, fulfilled_bags, status
      ) values (
        'res_' || replace(gen_random_uuid()::text, '-', ''),
        v_studio, v_order, v_item, v_lot.id, v_take, 0, 'active'
      );
      insert into public.finished_lot_movements (
        id, owner_id, studio_id, finished_lot_id, movement_type, direction, quantity_bags,
        quality_status, balance_after_on_hand, balance_after_reserved, reference_type, reference_id, created_at
      ) values (
        'mov_' || replace(gen_random_uuid()::text, '-', ''),
        v_owner, v_studio, v_lot.id, 'reservation', 'out', v_take, 'released',
        v_lot.on_hand_bags, v_lot.reserved_bags + v_take, 'mp_order', v_order, v_now
      );
      v_need := v_need - v_take;
    end loop;
    if v_need <> 0 then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.mp_idempotency (scope_key, request_hash, order_id)
  values (v_scope, v_hash, v_order);
  return jsonb_build_object('ok', true, 'orderId', v_order, 'idempotent', false, 'paymentStatus', 'offline_pending');
end;
$$;

create or replace function public.mp_cancel_retail_order(
  p_studio_id uuid,
  p_owner_id uuid,
  p_account_id text,
  p_order_id text,
  p_idempotency_key text,
  p_request_hash text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_scope text := p_studio_id::text || ':' || p_account_id || ':order.cancel:' || p_idempotency_key;
  v_hash text;
  v_status text;
  v_res record;
  v_lot record;
  v_left integer;
begin
  if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
     or p_request_hash is null or length(p_request_hash) <> 64 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  perform 1 from public.mp_orders
   where id = p_order_id and studio_id = p_studio_id and owner_id = p_owner_id
     and customer_account_id = p_account_id
   for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  select request_hash into v_hash from public.mp_idempotency where scope_key = v_scope;
  if found then
    if v_hash is distinct from p_request_hash then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ok', true, 'orderId', p_order_id, 'idempotent', true);
  end if;
  select status into v_status from public.mp_orders where id = p_order_id;
  if v_status <> 'awaiting_confirmation' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;
  for v_res in
    select * from public.mp_order_reservations
     where order_id = p_order_id and status in ('active', 'partially_fulfilled')
     order by finished_lot_id, id
     for update
  loop
    v_left := v_res.quantity_bags - v_res.fulfilled_bags;
    if v_left > 0 then
      select * into v_lot from public.finished_lots
       where id = v_res.finished_lot_id and studio_id = p_studio_id and owner_id = p_owner_id
       for update;
      if not found then
        raise exception 'STOCK_INVARIANT_VIOLATION' using errcode = 'P0001';
      end if;
      update public.finished_lots
         set reserved_bags = reserved_bags - v_left, updated_at = now()
       where id = v_lot.id and reserved_bags >= v_left;
      if not found then
        raise exception 'STOCK_INVARIANT_VIOLATION' using errcode = 'P0001';
      end if;
      insert into public.finished_lot_movements (
        id, owner_id, studio_id, finished_lot_id, movement_type, direction, quantity_bags,
        quality_status, balance_after_on_hand, balance_after_reserved, reference_type, reference_id
      ) values (
        'mov_' || replace(gen_random_uuid()::text, '-', ''),
        p_owner_id, p_studio_id, v_lot.id, 'reservation_release', 'in', v_left, 'released',
        v_lot.on_hand_bags, v_lot.reserved_bags - v_left, 'mp_order', p_order_id
      );
    end if;
    update public.mp_order_reservations
       set status = 'released', updated_at = now()
     where id = v_res.id;
  end loop;
  update public.mp_orders
     set status = 'cancelled', cancelled_at = now(), updated_at = now()
   where id = p_order_id;
  insert into public.mp_idempotency (scope_key, request_hash, order_id)
  values (v_scope, p_request_hash, p_order_id);
  return jsonb_build_object('ok', true, 'orderId', p_order_id, 'idempotent', false);
end;
$$;

-- Read the current official price and the available shared stock for mapped SKUs.
create or replace function public.mp_read_retail_quote(
  p_storefront_id text, p_studio_id uuid, p_owner_id uuid, p_skus text[]
) returns table (
  sku_id text, product_id text, product_name text, sku_name text, price_minor integer,
  stock_key text, available_bags bigint
)
language sql stable
security invoker
set search_path = ''
as $$
  select m.mp_sku_id, m.mp_product_id, m.product_name, m.sku_name, m.price_minor, s.id,
    coalesce((select sum(l.released_bags-l.reserved_bags)
      from public.finished_lots l
      where l.studio_id = p_studio_id and l.owner_id = p_owner_id and l.sku_id = s.id
        and l.quality_status = 'released'), 0)
    from public.mp_storefronts sf
    join public.mp_catalog_skus c on c.storefront_id = sf.id
    join public.mp_official_menu_skus m on m.mp_sku_id = c.mp_sku_id
    join public.skus s on s.id = c.internal_sku_id and s.product_id = c.product_id
   where sf.id = p_storefront_id and sf.studio_id = p_studio_id and sf.owner_id = p_owner_id
     and sf.status = 'active' and c.enabled and c.price_minor = m.price_minor
     and s.studio_id = p_studio_id and s.owner_id = p_owner_id and m.mp_sku_id = any(p_skus);
$$;

revoke all on function public.mp_write_customer_address(text,text,text,text,text,text,text,text,text,boolean,text,text) from public, anon, authenticated;
grant execute on function public.mp_write_customer_address(text,text,text,text,text,text,text,text,text,boolean,text,text) to service_role;
revoke all on function public.mp_create_retail_order(jsonb) from public, anon, authenticated;
grant execute on function public.mp_create_retail_order(jsonb) to service_role;
revoke all on function public.mp_cancel_retail_order(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.mp_cancel_retail_order(uuid,uuid,text,text,text,text) to service_role;
revoke all on function public.mp_read_retail_quote(text,uuid,uuid,text[]) from public, anon, authenticated;
grant execute on function public.mp_read_retail_quote(text,uuid,uuid,text[]) to service_role;
