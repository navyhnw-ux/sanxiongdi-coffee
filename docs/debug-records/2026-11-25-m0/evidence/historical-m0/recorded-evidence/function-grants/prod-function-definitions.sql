-- 生产 ehtorkecueqatwympgsy public/private 函数定义（只读导出，pg_get_functiondef）

-- private.current_user_email() owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.current_user_email()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select u.email::text from auth.users u where u.id = (select auth.uid());
$function$
;

-- private.handle_new_user() owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sid uuid;
  sname text;
begin
  sname := coalesce(
    nullif(trim(new.raw_user_meta_data->>'studio_name'), ''),
    '三兄弟工作室'
  );

  insert into public.profiles (id, display_name, studio_name, created_at, updated_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    sname,
    now(),
    now()
  )
  on conflict (id) do nothing;

  insert into public.studios (id, name, created_by)
  values (gen_random_uuid(), sname, new.id)
  returning id into sid;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (sid, new.id, 'owner', 'active')
  on conflict (studio_id, user_id) do nothing;

  -- locations.id is text in this schema
  insert into public.locations (id, owner_id, studio_id, code, name, is_default, created_at)
  values (gen_random_uuid()::text, new.id, sid, 'MAIN', '主仓', true, now())
  on conflict (owner_id, code) do nothing;

  return new;
end;
$function$
;

-- private.has_studio_role(p_studio_id uuid, p_roles text[]) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.has_studio_role(p_studio_id uuid, p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.studio_members m
    where m.studio_id = p_studio_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$function$
;

-- private.is_studio_member(p_studio_id uuid) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.is_studio_member(p_studio_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.studio_members m
    where m.studio_id = p_studio_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$function$
;

-- private.r82_apply_green_mutation(p_balance inventory_balances, p_kind text, p_qty integer, p_quality text) owner=postgres secdef=True config={"search_path=\"\""} acl=None
CREATE OR REPLACE FUNCTION private.r82_apply_green_mutation(p_balance inventory_balances, p_kind text, p_qty integer, p_quality text DEFAULT 'pending'::text)
 RETURNS inventory_balances
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.inventory_balances := p_balance;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
  if p_kind = 'receipt' then
    b.on_hand_grams := b.on_hand_grams + p_qty;
    if p_quality in ('pending','retest') then b.pending_qty := b.pending_qty + p_qty;
    elsif p_quality = 'released' then b.released_qty := b.released_qty + p_qty;
    elsif p_quality = 'quarantined' then b.quarantined_qty := b.quarantined_qty + p_qty;
    elsif p_quality = 'rejected' then b.rejected_qty := b.rejected_qty + p_qty;
    else raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
  elsif p_kind = 'quality_release' then
    if b.pending_qty < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
    b.pending_qty := b.pending_qty - p_qty; b.released_qty := b.released_qty + p_qty;
  elsif p_kind = 'reserve' then
    if (b.released_qty - b.reserved_qty) < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
    b.reserved_qty := b.reserved_qty + p_qty;
  elsif p_kind = 'release_reservation' then
    if b.reserved_qty < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
    b.reserved_qty := b.reserved_qty - p_qty;
  elsif p_kind = 'issue_out' then
    if (b.released_qty - b.reserved_qty) < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
    b.on_hand_grams := b.on_hand_grams - p_qty; b.released_qty := b.released_qty - p_qty;
  elsif p_kind = 'return_in' then
    b.on_hand_grams := b.on_hand_grams + p_qty; b.released_qty := b.released_qty + p_qty;
  elsif p_kind = 'reversal_out' then
    if p_quality in ('pending','retest') then
      if b.pending_qty < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
      b.pending_qty := b.pending_qty - p_qty;
    elsif p_quality = 'released' then
      if b.released_qty < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
      b.released_qty := b.released_qty - p_qty;
      if b.reserved_qty > b.released_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
    else raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
    if b.on_hand_grams < p_qty then raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001'; end if;
    b.on_hand_grams := b.on_hand_grams - p_qty;
  else raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
  return b;
end;
$function$
;

-- private.r82_idempotent_get(p_studio_id uuid, p_op text, p_key text) owner=postgres secdef=True config={"search_path=\"\""} acl=None
CREATE OR REPLACE FUNCTION private.r82_idempotent_get(p_studio_id uuid, p_op text, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb;
begin
  if p_key is null or length(trim(p_key)) = 0 then return null; end if;
  select result into v from public.studio_rpc_idempotency
  where studio_id = p_studio_id and op = p_op and idempotency_key = p_key;
  return v;
end;
$function$
;

-- private.r82_idempotent_put(p_studio_id uuid, p_op text, p_key text, p_result jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl=None
CREATE OR REPLACE FUNCTION private.r82_idempotent_put(p_studio_id uuid, p_op text, p_key text, p_result jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_key is null or length(trim(p_key)) = 0 then return; end if;
  insert into public.studio_rpc_idempotency(studio_id, op, idempotency_key, result)
  values (p_studio_id, p_op, p_key, p_result)
  on conflict do nothing;
end;
$function$
;

-- private.r82_lock_balance(p_studio_id uuid, p_lot_id text, p_location_id text, p_owner_id uuid) owner=postgres secdef=True config={"search_path=\"\""} acl=None
CREATE OR REPLACE FUNCTION private.r82_lock_balance(p_studio_id uuid, p_lot_id text, p_location_id text, p_owner_id uuid)
 RETURNS inventory_balances
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.inventory_balances;
begin
  select * into b from public.inventory_balances
  where studio_id = p_studio_id and green_bean_lot_id = p_lot_id and location_id = p_location_id
  for update;
  if not found then
    insert into public.inventory_balances (
      id, owner_id, studio_id, green_bean_lot_id, location_id,
      on_hand_grams, released_qty, pending_qty, quarantined_qty, rejected_qty, reserved_qty, updated_at
    ) values (
      gen_random_uuid()::text, p_owner_id, p_studio_id, p_lot_id, p_location_id,
      0,0,0,0,0,0, now()
    ) returning * into b;
  end if;
  return b;
end;
$function$
;

-- private.r82_persist_balance(p_balance inventory_balances) owner=postgres secdef=True config={"search_path=\"\""} acl=None
CREATE OR REPLACE FUNCTION private.r82_persist_balance(p_balance inventory_balances)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.inventory_balances set
    on_hand_grams = p_balance.on_hand_grams,
    released_qty = p_balance.released_qty,
    pending_qty = p_balance.pending_qty,
    quarantined_qty = p_balance.quarantined_qty,
    rejected_qty = p_balance.rejected_qty,
    reserved_qty = p_balance.reserved_qty,
    updated_at = now()
  where id = p_balance.id;
end;
$function$
;

-- private.r82_require_writer(p_studio_id uuid) owner=postgres secdef=True config={"search_path=\"\""} acl=None
CREATE OR REPLACE FUNCTION private.r82_require_writer(p_studio_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (select auth.uid()) is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if not private.has_studio_role(p_studio_id, array['owner','manager','roaster']::text[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end;
$function$
;

-- public.accept_studio_invite(p_token_hash text) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.accept_studio_invite(p_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_email text := private.current_user_email();
  v_invite public.studio_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;

  if p_token_hash is null or length(trim(p_token_hash)) = 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_invite
  from public.studio_invites
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'REVOKED' using errcode = 'P0001';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'USED' using errcode = 'P0001';
  end if;

  if v_invite.expires_at < now() then
    raise exception 'EXPIRED' using errcode = 'P0001';
  end if;

  if v_invite.email is not null
     and length(trim(v_invite.email)) > 0
     and v_email is not null
     and lower(v_email) <> lower(v_invite.email) then
    raise exception 'EMAIL_MISMATCH' using errcode = '42501';
  end if;

  insert into public.studio_members (studio_id, user_id, role, status, last_active_at)
  values (
    v_invite.studio_id,
    v_uid,
    v_invite.role,
    'active',
    now()
  )
  on conflict (studio_id, user_id) do update
    set role = excluded.role,
        status = 'active',
        last_active_at = now();

  update public.studio_invites
  set accepted_at = now()
  where id = v_invite.id;

  return jsonb_build_object(
    'ok', true,
    'studioId', v_invite.studio_id,
    'role', v_invite.role
  );
end;
$function$
;

-- public.deny_finished_lot_movement_mutation() owner=postgres secdef=False config={search_path=public} acl={=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.deny_finished_lot_movement_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  raise exception 'finished_lot_movements 只允许追加，禁止 UPDATE/DELETE';
end;
$function$
;

-- public.deny_inventory_movement_mutation() owner=postgres secdef=False config={search_path=public} acl={=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.deny_inventory_movement_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  raise exception 'inventory_movements 只允许追加，禁止 UPDATE/DELETE';
end;
$function$
;

-- public.is_owner(p_owner uuid) owner=postgres secdef=False config={search_path=public} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.is_owner(p_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select p_owner is not null and p_owner = (select auth.uid());
$function$
;

-- public.r82_finish_roast_batch(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_finish_roast_batch(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_batch text := p_payload->>'roastBatchId';
  v_input int := (p_payload->>'actualInputGrams')::int;
  v_output int := (p_payload->>'dropOutputGrams')::int;
  v_loss int := coalesce((p_payload->>'lossGrams')::int, 0);
  v_cached jsonb; v_batch_row public.roast_batches; v_lot text := gen_random_uuid()::text;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'finish_roast_batch', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  if v_input is null or v_output is null or v_input <> v_output + v_loss then
    raise exception 'INVALID_INPUT' using errcode='22023';
  end if;
  select * into v_batch_row from public.roast_batches where id = v_batch and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  update public.roast_batches set status='completed', actual_input_grams=v_input, drop_output_grams=v_output,
    loss_grams=v_loss, loss_reason=p_payload->>'lossReason', updated_at=now() where id=v_batch;
  insert into public.roasted_lots(id, owner_id, studio_id, roast_batch_id, lot_code, on_hand_grams, quality_status, created_at, updated_at)
  values (v_lot, v_batch_row.owner_id, p_studio_id, v_batch, coalesce(p_payload->>'lotCode','RL-'||substr(v_lot,1,8)), v_output, 'pending', now(), now());
  v_cached := jsonb_build_object('ok', true, 'roastedLotId', v_lot, 'roastBatchId', v_batch);
  perform private.r82_idempotent_put(p_studio_id, 'finish_roast_batch', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_post_blend(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_post_blend(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_item jsonb; v_lot public.roasted_lots; v_need int;
  v_run text := gen_random_uuid()::text; v_out text := gen_random_uuid()::text;
  v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_anchor text; v_code text := coalesce(p_payload->>'code','PR-BLEND-'||substr(v_run,1,8));
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'post_blend', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_payload->'inputs','[]'::jsonb)) loop
    select * into v_lot from public.roasted_lots where id = v_item->>'roastedLotId' and studio_id = p_studio_id for update;
    if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
    if v_lot.quality_status is distinct from 'released' then raise exception 'QUALITY_BLOCKED' using errcode='P0001'; end if;
    v_need := (v_item->>'grams')::int;
    if v_lot.on_hand_grams < v_need then raise exception 'INSUFFICIENT_STOCK' using errcode='P0001'; end if;
    update public.roasted_lots set on_hand_grams = on_hand_grams - v_need, updated_at = now() where id = v_lot.id;
    if v_anchor is null then v_anchor := v_lot.roast_batch_id; end if;
  end loop;
  insert into public.production_runs(
    id, owner_id, studio_id, run_type, status, code, title, target_input_grams,
    currency_code, idempotency_key, created_at, updated_at, completed_at
  ) values (
    v_run, v_owner, p_studio_id, 'blend_post', 'completed', v_code,
    coalesce(p_payload->>'title','拼配'), coalesce((p_payload->>'outputGrams')::int,0),
    'CNY', case when v_key='' then v_run else v_key end, now(), now(), now()
  );
  insert into public.roasted_lots(id, owner_id, studio_id, roast_batch_id, lot_code, on_hand_grams, quality_status, measure_point, created_at, updated_at)
  values (
    v_out, v_owner, p_studio_id, coalesce(v_anchor, p_payload->>'anchorRoastBatchId'),
    coalesce(p_payload->>'outputLotCode','BLEND-'||substr(v_out,1,8)),
    coalesce((p_payload->>'outputGrams')::int,0), 'pending', 'blend_post', now(), now()
  );
  v_cached := jsonb_build_object('ok', true, 'productionRunId', v_run, 'outputLotId', v_out);
  perform private.r82_idempotent_put(p_studio_id, 'post_blend', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_post_goods_receipt(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_post_goods_receipt(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_doc_id text := p_payload->>'documentId';
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_doc public.inventory_documents; v_line record;
  v_bal public.inventory_balances; v_owner uuid;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'post_goods_receipt', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  select * into v_doc from public.inventory_documents where id = v_doc_id and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_doc.status = 'posted' then return jsonb_build_object('ok', true, 'documentId', v_doc.id, 'idempotent', true); end if;
  if v_doc.status <> 'draft' or v_doc.document_type <> 'goods_receipt' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  v_owner := v_doc.owner_id;
  for v_line in select * from public.inventory_document_lines where document_id = v_doc_id order by line_no loop
    v_bal := private.r82_lock_balance(p_studio_id, v_line.green_bean_lot_id, v_line.location_id, v_owner);
    v_bal := private.r82_apply_green_mutation(v_bal, 'receipt', v_line.quantity_grams::int, v_line.quality_status);
    perform private.r82_persist_balance(v_bal);
    insert into public.inventory_movements (
      id, owner_id, studio_id, document_id, document_line_id, green_bean_lot_id, location_id,
      movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
    ) values (
      gen_random_uuid()::text, v_owner, p_studio_id, v_doc_id, v_line.id, v_line.green_bean_lot_id, v_line.location_id,
      'goods_receipt', v_line.quantity_grams, v_line.quality_status, 'in', v_bal.on_hand_grams, now()
    );
  end loop;
  update public.inventory_documents set status = 'posted', posted_at = now(), updated_at = now() where id = v_doc_id;
  v_cached := jsonb_build_object('ok', true, 'documentId', v_doc_id);
  perform private.r82_idempotent_put(p_studio_id, 'post_goods_receipt', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_post_packaging(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_post_packaging(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_lot public.roasted_lots;
  v_need int := coalesce((p_payload->>'inputGrams')::int,0);
  v_bags int := coalesce((p_payload->>'outputBags')::int,0);
  v_run text := gen_random_uuid()::text; v_fin text := gen_random_uuid()::text;
  v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_src text := p_payload->>'roastedLotId';
  v_sku text := p_payload->>'skuId';
  v_code text := coalesce(p_payload->>'code','PR-PACK-'||substr(v_run,1,8));
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'post_packaging', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  if v_sku is null then raise exception 'INVALID_INPUT' using errcode='22023'; end if;
  select * into v_lot from public.roasted_lots where id = v_src and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  if v_lot.quality_status is distinct from 'released' then raise exception 'QUALITY_BLOCKED' using errcode='P0001'; end if;
  if v_lot.on_hand_grams < v_need then raise exception 'INSUFFICIENT_STOCK' using errcode='P0001'; end if;
  update public.roasted_lots set on_hand_grams = on_hand_grams - v_need, updated_at = now() where id = v_src;
  insert into public.production_runs(
    id, owner_id, studio_id, run_type, status, code, title, target_bags, currency_code, idempotency_key, created_at, updated_at, completed_at
  ) values (
    v_run, v_owner, p_studio_id, 'packaging', 'completed', v_code,
    coalesce(p_payload->>'title','包装'), v_bags, 'CNY',
    case when v_key='' then v_run else v_key end, now(), now(), now()
  );
  insert into public.finished_lots(
    id, owner_id, studio_id, sku_id, lot_code, on_hand_bags, pending_bags, released_bags, rejected_bags, quarantined_bags,
    quality_status, production_run_id, created_at, updated_at
  ) values (
    v_fin, v_owner, p_studio_id, v_sku,
    coalesce(p_payload->>'finishedLotCode','FG-'||substr(v_fin,1,8)),
    v_bags, v_bags, 0, 0, 0, 'pending', v_run, now(), now()
  );
  v_cached := jsonb_build_object('ok', true, 'productionRunId', v_run, 'finishedLotId', v_fin);
  perform private.r82_idempotent_put(p_studio_id, 'post_packaging', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_post_shipment(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_post_shipment(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_item jsonb; v_lot public.finished_lots;
  v_ship text := gen_random_uuid()::text; v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_order text := p_payload->>'orderId'; v_bags int;
  v_code text := coalesce(p_payload->>'code','SH-'||substr(v_ship,1,8));
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'post_shipment', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  if v_order is null then raise exception 'INVALID_INPUT' using errcode='22023'; end if;
  insert into public.shipments(id, owner_id, studio_id, code, order_id, status, idempotency_key, posted_at, created_at, updated_at)
  values (v_ship, v_owner, p_studio_id, v_code, v_order, 'posted', case when v_key='' then v_ship else v_key end, now(), now(), now());
  for v_item in select * from jsonb_array_elements(coalesce(p_payload->'lines','[]'::jsonb)) loop
    v_bags := (v_item->>'bags')::int;
    select * into v_lot from public.finished_lots where id = v_item->>'finishedLotId' and studio_id = p_studio_id for update;
    if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
    if coalesce(v_lot.released_bags,0) < v_bags then raise exception 'INSUFFICIENT_STOCK' using errcode='P0001'; end if;
    update public.finished_lots set
      on_hand_bags = on_hand_bags - v_bags,
      released_bags = greatest(coalesce(released_bags,0) - v_bags, 0),
      reserved_bags = greatest(coalesce(reserved_bags,0) - least(coalesce(reserved_bags,0), v_bags), 0),
      updated_at = now()
    where id = v_lot.id;
    insert into public.finished_lot_movements(
      id, owner_id, studio_id, finished_lot_id, movement_type, quantity_bags, direction,
      quality_status, balance_after_on_hand, balance_after_reserved, created_at
    ) values (
      gen_random_uuid()::text, v_owner, p_studio_id, v_lot.id, 'shipment', v_bags, 'out',
      'released',
      (select on_hand_bags from public.finished_lots where id = v_lot.id),
      (select coalesce(reserved_bags,0) from public.finished_lots where id = v_lot.id),
      now()
    );
  end loop;
  v_cached := jsonb_build_object('ok', true, 'shipmentId', v_ship);
  perform private.r82_idempotent_put(p_studio_id, 'post_shipment', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_receive_return_qc(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_receive_return_qc(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_lot public.finished_lots;
  v_id text := p_payload->>'finishedLotId'; v_bags int := (p_payload->>'bags')::int;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'receive_return_qc', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  select * into v_lot from public.finished_lots where id = v_id and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  update public.finished_lots set
    on_hand_bags = on_hand_bags + v_bags,
    pending_bags = coalesce(pending_bags,0) + v_bags,
    updated_at = now()
  where id = v_id;
  v_cached := jsonb_build_object('ok', true, 'finishedLotId', v_id, 'pendingBags', coalesce(v_lot.pending_bags,0)+v_bags);
  perform private.r82_idempotent_put(p_studio_id, 'receive_return_qc', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_release_green_quality(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_release_green_quality(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_lot text := p_payload->>'greenBeanLotId';
  v_loc text := p_payload->>'locationId';
  v_qty int := (p_payload->>'quantityGrams')::int;
  v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_cached jsonb; v_bal public.inventory_balances; v_doc text := gen_random_uuid()::text;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'release_green_quality', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  v_bal := private.r82_lock_balance(p_studio_id, v_lot, v_loc, v_owner);
  v_bal := private.r82_apply_green_mutation(v_bal, 'quality_release', v_qty);
  perform private.r82_persist_balance(v_bal);
  insert into public.inventory_documents(id, owner_id, studio_id, document_type, status, idempotency_key, posted_at, created_at, updated_at)
  values (v_doc, v_owner, p_studio_id, 'quality_release', 'posted', case when v_key='' then v_doc else v_key end, now(), now(), now());
  insert into public.inventory_movements(
    id, owner_id, studio_id, document_id, green_bean_lot_id, location_id,
    movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
  ) values (
    gen_random_uuid()::text, v_owner, p_studio_id, v_doc, v_lot, v_loc,
    'quality_release', v_qty, 'released', 'in', v_bal.on_hand_grams, now()
  );
  v_cached := jsonb_build_object('ok', true, 'balanceId', v_bal.id, 'releasedQty', v_bal.released_qty);
  perform private.r82_idempotent_put(p_studio_id, 'release_green_quality', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_release_green_reservation(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_release_green_reservation(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_lot text := p_payload->>'greenBeanLotId'; v_loc text := p_payload->>'locationId';
  v_qty int := (p_payload->>'quantityGrams')::int; v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_cached jsonb; v_bal public.inventory_balances; v_doc text := gen_random_uuid()::text;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'release_green_reservation', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  v_bal := private.r82_lock_balance(p_studio_id, v_lot, v_loc, v_owner);
  v_bal := private.r82_apply_green_mutation(v_bal, 'release_reservation', v_qty);
  perform private.r82_persist_balance(v_bal);
  insert into public.inventory_documents(id, owner_id, studio_id, document_type, status, idempotency_key, posted_at, created_at, updated_at)
  values (v_doc, v_owner, p_studio_id, 'reservation_release', 'posted', case when v_key='' then v_doc else v_key end, now(), now(), now());
  insert into public.inventory_movements(
    id, owner_id, studio_id, document_id, green_bean_lot_id, location_id,
    movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
  ) values (
    gen_random_uuid()::text, v_owner, p_studio_id, v_doc, v_lot, v_loc,
    'reservation_release', v_qty, 'released', 'in', v_bal.on_hand_grams, now()
  );
  v_cached := jsonb_build_object('ok', true, 'balanceId', v_bal.id, 'reservedQty', v_bal.reserved_qty);
  perform private.r82_idempotent_put(p_studio_id, 'release_green_reservation', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_reserve_finished(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_reserve_finished(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_lot public.finished_lots;
  v_id text := p_payload->>'finishedLotId'; v_bags int := (p_payload->>'bags')::int;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'reserve_finished', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  select * into v_lot from public.finished_lots where id = v_id and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  if coalesce(v_lot.released_bags,0) - coalesce(v_lot.reserved_bags,0) < v_bags then
    raise exception 'INSUFFICIENT_STOCK' using errcode='P0001';
  end if;
  update public.finished_lots set reserved_bags = coalesce(reserved_bags,0) + v_bags, updated_at = now() where id = v_id;
  v_cached := jsonb_build_object('ok', true, 'finishedLotId', v_id, 'bags', v_bags);
  perform private.r82_idempotent_put(p_studio_id, 'reserve_finished', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_reserve_green(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_reserve_green(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_lot text := p_payload->>'greenBeanLotId'; v_loc text := p_payload->>'locationId';
  v_qty int := (p_payload->>'quantityGrams')::int; v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_cached jsonb; v_bal public.inventory_balances; v_doc text := gen_random_uuid()::text;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'reserve_green', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  v_bal := private.r82_lock_balance(p_studio_id, v_lot, v_loc, v_owner);
  v_bal := private.r82_apply_green_mutation(v_bal, 'reserve', v_qty);
  perform private.r82_persist_balance(v_bal);
  insert into public.inventory_documents(id, owner_id, studio_id, document_type, status, idempotency_key, posted_at, created_at, updated_at)
  values (v_doc, v_owner, p_studio_id, 'reservation', 'posted', case when v_key='' then v_doc else v_key end, now(), now(), now());
  insert into public.inventory_movements(
    id, owner_id, studio_id, document_id, green_bean_lot_id, location_id,
    movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
  ) values (
    gen_random_uuid()::text, v_owner, p_studio_id, v_doc, v_lot, v_loc,
    'reservation', v_qty, 'released', 'out', v_bal.on_hand_grams, now()
  );
  v_cached := jsonb_build_object('ok', true, 'balanceId', v_bal.id, 'reservedQty', v_bal.reserved_qty);
  perform private.r82_idempotent_put(p_studio_id, 'reserve_green', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_resolve_return_qc(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_resolve_return_qc(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_cached jsonb; v_lot public.finished_lots;
  v_id text := p_payload->>'finishedLotId'; v_bags int := (p_payload->>'bags')::int;
  v_decision text := p_payload->>'decision';
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'resolve_return_qc', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  select * into v_lot from public.finished_lots where id = v_id and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  if coalesce(v_lot.pending_bags,0) < v_bags then raise exception 'INSUFFICIENT_STOCK' using errcode='P0001'; end if;
  if v_decision = 'release' then
    update public.finished_lots set pending_bags = pending_bags - v_bags,
      released_bags = coalesce(released_bags,0) + v_bags, updated_at = now() where id = v_id;
  elsif v_decision = 'reject' then
    update public.finished_lots set pending_bags = pending_bags - v_bags,
      rejected_bags = coalesce(rejected_bags,0) + v_bags, on_hand_bags = on_hand_bags - v_bags, updated_at = now() where id = v_id;
  else raise exception 'INVALID_INPUT' using errcode='22023'; end if;
  v_cached := jsonb_build_object('ok', true, 'finishedLotId', v_id, 'decision', v_decision, 'bags', v_bags);
  perform private.r82_idempotent_put(p_studio_id, 'resolve_return_qc', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_reverse_goods_receipt(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_reverse_goods_receipt(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_doc_id text := p_payload->>'documentId';
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_reason text := coalesce(p_payload->>'reason','');
  v_cached jsonb; v_doc public.inventory_documents; v_line record;
  v_bal public.inventory_balances; v_rev_id text := gen_random_uuid()::text; v_owner uuid;
begin
  perform private.r82_require_writer(p_studio_id);
  if length(trim(v_key))=0 or length(trim(v_reason))=0 then raise exception 'INVALID_INPUT' using errcode='22023'; end if;
  v_cached := private.r82_idempotent_get(p_studio_id, 'reverse_goods_receipt', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  select * into v_doc from public.inventory_documents where id = v_doc_id and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
  if v_doc.status <> 'posted' or v_doc.document_type <> 'goods_receipt' then raise exception 'CONFLICT' using errcode='P0001'; end if;
  v_owner := v_doc.owner_id;
  insert into public.inventory_documents (
    id, owner_id, studio_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at
  ) values (v_rev_id, v_owner, p_studio_id, 'goods_receipt_reversal', 'posted', v_key, v_doc_id, v_reason, now(), now(), now());
  for v_line in select * from public.inventory_document_lines where document_id = v_doc_id loop
    v_bal := private.r82_lock_balance(p_studio_id, v_line.green_bean_lot_id, v_line.location_id, v_owner);
    v_bal := private.r82_apply_green_mutation(v_bal, 'reversal_out', v_line.quantity_grams::int, v_line.quality_status);
    perform private.r82_persist_balance(v_bal);
    insert into public.inventory_movements (
      id, owner_id, studio_id, document_id, document_line_id, green_bean_lot_id, location_id,
      movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
    ) values (
      gen_random_uuid()::text, v_owner, p_studio_id, v_rev_id, v_line.id, v_line.green_bean_lot_id, v_line.location_id,
      'goods_receipt_reversal', v_line.quantity_grams, v_line.quality_status, 'out', v_bal.on_hand_grams, now()
    );
  end loop;
  update public.inventory_documents set status = 'reversed', updated_at = now() where id = v_doc_id;
  v_cached := jsonb_build_object('ok', true, 'reversalDocumentId', v_rev_id);
  perform private.r82_idempotent_put(p_studio_id, 'reverse_goods_receipt', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_roast_issue(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_roast_issue(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_lot text := p_payload->>'greenBeanLotId'; v_loc text := p_payload->>'locationId';
  v_qty int := (p_payload->>'quantityGrams')::int; v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_notes text := p_payload->>'notes';
  v_cached jsonb; v_bal public.inventory_balances;
  v_doc text := gen_random_uuid()::text; v_line text := gen_random_uuid()::text;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'roast_issue', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  v_bal := private.r82_lock_balance(p_studio_id, v_lot, v_loc, v_owner);
  v_bal := private.r82_apply_green_mutation(v_bal, 'issue_out', v_qty);
  perform private.r82_persist_balance(v_bal);
  insert into public.inventory_documents(id, owner_id, studio_id, document_type, status, idempotency_key, notes, posted_at, created_at, updated_at)
  values (v_doc, v_owner, p_studio_id, 'roast_issue', 'posted', case when v_key='' then v_doc else v_key end, v_notes, now(), now(), now());
  insert into public.inventory_document_lines(id, document_id, studio_id, line_no, green_bean_lot_id, location_id, quantity_grams, quality_status, currency_code)
  values (v_line, v_doc, p_studio_id, 1, v_lot, v_loc, v_qty, 'released', 'CNY');
  insert into public.inventory_movements(
    id, owner_id, studio_id, document_id, document_line_id, green_bean_lot_id, location_id,
    movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
  ) values (
    gen_random_uuid()::text, v_owner, p_studio_id, v_doc, v_line, v_lot, v_loc,
    'roast_issue', v_qty, 'released', 'out', v_bal.on_hand_grams, now()
  );
  v_cached := jsonb_build_object('ok', true, 'documentId', v_doc, 'balanceId', v_bal.id, 'onHandGrams', v_bal.on_hand_grams);
  perform private.r82_idempotent_put(p_studio_id, 'roast_issue', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.r82_roast_return(p_studio_id uuid, p_payload jsonb) owner=postgres secdef=True config={"search_path=\"\""} acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.r82_roast_return(p_studio_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := coalesce(p_payload->>'idempotencyKey','');
  v_lot text := p_payload->>'greenBeanLotId'; v_loc text := p_payload->>'locationId';
  v_qty int := (p_payload->>'quantityGrams')::int; v_owner uuid := (p_payload->>'ownerId')::uuid;
  v_issue text := nullif(p_payload->>'issueDocumentId','');
  v_cached jsonb; v_bal public.inventory_balances; v_doc text := gen_random_uuid()::text;
  v_issued int; v_returned int;
begin
  perform private.r82_require_writer(p_studio_id);
  v_cached := private.r82_idempotent_get(p_studio_id, 'roast_return', v_key);
  if v_cached is not null then return v_cached || jsonb_build_object('idempotent', true); end if;
  if v_issue is not null then
    select coalesce(sum(l.quantity_grams),0)::int into v_issued
    from public.inventory_document_lines l
    join public.inventory_documents d on d.id = l.document_id
    where d.id = v_issue and d.studio_id = p_studio_id and d.document_type = 'roast_issue';
    select coalesce(sum(l.quantity_grams),0)::int into v_returned
    from public.inventory_document_lines l
    join public.inventory_documents d on d.id = l.document_id
    where d.reference_document_id = v_issue and d.studio_id = p_studio_id and d.document_type = 'roast_return';
    if v_returned + v_qty > v_issued then raise exception 'INSUFFICIENT_STOCK' using errcode='P0001'; end if;
  end if;
  v_bal := private.r82_lock_balance(p_studio_id, v_lot, v_loc, v_owner);
  v_bal := private.r82_apply_green_mutation(v_bal, 'return_in', v_qty);
  perform private.r82_persist_balance(v_bal);
  insert into public.inventory_documents(id, owner_id, studio_id, document_type, status, idempotency_key, reference_document_id, posted_at, created_at, updated_at)
  values (v_doc, v_owner, p_studio_id, 'roast_return', 'posted', case when v_key='' then v_doc else v_key end, v_issue, now(), now(), now());
  insert into public.inventory_document_lines(id, document_id, studio_id, line_no, green_bean_lot_id, location_id, quantity_grams, quality_status, currency_code)
  values (gen_random_uuid()::text, v_doc, p_studio_id, 1, v_lot, v_loc, v_qty, 'released', 'CNY');
  insert into public.inventory_movements(
    id, owner_id, studio_id, document_id, green_bean_lot_id, location_id,
    movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at
  ) values (
    gen_random_uuid()::text, v_owner, p_studio_id, v_doc, v_lot, v_loc,
    'roast_return', v_qty, 'released', 'in', v_bal.on_hand_grams, now()
  );
  v_cached := jsonb_build_object('ok', true, 'documentId', v_doc, 'balanceId', v_bal.id);
  perform private.r82_idempotent_put(p_studio_id, 'roast_return', v_key, v_cached);
  return v_cached;
end;
$function$
;

-- public.rls_auto_enable() owner=postgres secdef=True config={search_path=pg_catalog} acl={=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$
;
