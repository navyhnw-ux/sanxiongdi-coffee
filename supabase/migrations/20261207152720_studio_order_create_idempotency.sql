-- The keyed order and its response receipt commit in one transaction.
create or replace function public.r82_create_order_draft(p_studio_id uuid, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_key text := p_payload->>'idempotencyKey';
  v_hash text := encode(sha256(convert_to((p_payload - 'idempotencyKey' - 'ownerId')::text, 'UTF8')), 'hex');
  v_old jsonb;
  v_response jsonb;
  v_owner uuid;
  v_customer text := p_payload->>'customerId';
  v_items jsonb := p_payload->'items';
  v_id text := gen_random_uuid()::text;
  v_code text := 'SO-' || upper(replace(v_id, '-', ''));
  v_now timestamptz := now();
begin
  perform private.r82_require_writer(p_studio_id);
  if v_key is null or v_key !~ '^[A-Za-z0-9._:-]{8,128}$'
     or v_customer is null or jsonb_typeof(v_items) is distinct from 'array' then
    raise exception 'INVALID_INPUT';
  end if;
  if jsonb_array_length(v_items) not between 1 and 100 then raise exception 'INVALID_INPUT'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_studio_id::text || ':create_order_draft:' || v_key, 0));
  v_old := private.r82_idempotent_get(p_studio_id, 'create_order_draft', v_key);
  if v_old is not null then
    if v_old->>'hash' is distinct from v_hash then raise exception 'CONFLICT_IDEMPOTENCY_KEY'; end if;
    return v_old->'response';
  end if;
  select owner_id into v_owner from public.customers where id = v_customer and studio_id = p_studio_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_items) as x(line)
    where jsonb_typeof(line) is distinct from 'object'
       or coalesce(line->>'quantityBags','') !~ '^[1-9][0-9]{0,8}$'
       or coalesce(line->>'unitPriceMinor','0') !~ '^[0-9]{1,9}$'
       or coalesce(line->>'skuId','') = ''
  ) then raise exception 'INVALID_INPUT'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_items) as x(line)
    where not exists (select 1 from public.skus s where s.id = line->>'skuId' and s.studio_id = p_studio_id and s.owner_id = v_owner)
  ) then raise exception 'NOT_FOUND'; end if;

  insert into public.orders (id, studio_id, owner_id, code, customer_id, status, delivery_date, notes, is_demo, created_at, updated_at)
  values (v_id, p_studio_id, v_owner, v_code, v_customer, 'draft', p_payload->>'deliveryDate', p_payload->>'notes',
    coalesce((p_payload->>'isDemo')::boolean, false), v_now, v_now);
  insert into public.order_items (id, studio_id, order_id, line_no, sku_id, quantity_bags, shipped_bags, unit_price_minor, currency_code)
  select gen_random_uuid()::text, p_studio_id, v_id, n, line->>'skuId', (line->>'quantityBags')::integer, 0,
    coalesce((line->>'unitPriceMinor')::integer, 0), 'CNY'
  from jsonb_array_elements(v_items) with ordinality as x(line,n);
  insert into public.audit_logs (id, studio_id, owner_id, action, entity_type, entity_id, details_json, created_at)
  values (gen_random_uuid()::text, p_studio_id, v_owner, 'order.create', 'order', v_id, jsonb_build_object('code', v_code), v_now);
  v_response := jsonb_build_object('order', jsonb_build_object(
    'id', v_id, 'code', v_code, 'customerId', v_customer, 'status', 'draft',
    'deliveryDate', p_payload->>'deliveryDate', 'notes', p_payload->>'notes',
    'isDemo', coalesce((p_payload->>'isDemo')::boolean, false), 'confirmedAt', null, 'createdAt', v_now));
  perform private.r82_idempotent_put(p_studio_id, 'create_order_draft', v_key,
    jsonb_build_object('hash', v_hash, 'response', v_response));
  return v_response;
end;
$$;
revoke all on function public.r82_create_order_draft(uuid, jsonb) from public, anon;
grant execute on function public.r82_create_order_draft(uuid, jsonb) to authenticated;
