-- =============================================================================
-- R8.2 P0-2：库存关键记账 Postgres RPC（原子事务）
-- 只进仓库，不对线上 apply。ID 类型与现网一致（text）；鉴权 has_studio_role。
-- =============================================================================

-- 扩展单据类型（生豆生产领退料等）
alter table public.inventory_documents drop constraint if exists inventory_documents_document_type_check;
alter table public.inventory_documents
  add constraint inventory_documents_document_type_check
  check (document_type in (
    'goods_receipt','reversal','goods_receipt_reversal',
    'quality_release','reservation','reservation_release',
    'roast_issue','roast_return'
  ));

-- 成品质量分层（P0-5 / R8.2）
alter table public.finished_lots add column if not exists pending_bags integer not null default 0;
alter table public.finished_lots add column if not exists released_bags integer not null default 0;
alter table public.finished_lots add column if not exists rejected_bags integer not null default 0;
alter table public.finished_lots add column if not exists quarantined_bags integer not null default 0;

-- 烘焙损耗字段
alter table public.roast_batches add column if not exists loss_grams integer;
alter table public.roast_batches add column if not exists loss_reason text;

create table if not exists public.studio_rpc_idempotency (
  studio_id uuid not null references public.studios(id) on delete cascade,
  op text not null,
  idempotency_key text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (studio_id, op, idempotency_key)
);

create or replace function private.r82_require_writer(p_studio_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if not private.has_studio_role(p_studio_id, array['owner','manager','roaster']::text[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.r82_idempotent_get(p_studio_id uuid, p_op text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if p_key is null or length(trim(p_key)) = 0 then return null; end if;
  select result into v from public.studio_rpc_idempotency
  where studio_id = p_studio_id and op = p_op and idempotency_key = p_key;
  return v;
end;
$$;

create or replace function private.r82_idempotent_put(p_studio_id uuid, p_op text, p_key text, p_result jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or length(trim(p_key)) = 0 then return; end if;
  insert into public.studio_rpc_idempotency(studio_id, op, idempotency_key, result)
  values (p_studio_id, p_op, p_key, p_result)
  on conflict do nothing;
end;
$$;

create or replace function private.r82_lock_balance(
  p_studio_id uuid, p_lot_id text, p_location_id text, p_owner_id uuid
) returns public.inventory_balances
language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function private.r82_apply_green_mutation(
  p_balance public.inventory_balances, p_kind text, p_qty integer, p_quality text default 'pending'
) returns public.inventory_balances
language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function private.r82_persist_balance(p_balance public.inventory_balances)
returns void language plpgsql security definer set search_path = '' as $$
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
$$;

-- ===== 公开 RPC（参数：studio_id + payload jsonb）=====

create or replace function public.r82_post_goods_receipt(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_reverse_goods_receipt(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_release_green_quality(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_reserve_green(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_release_green_reservation(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_roast_issue(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_roast_return(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_finish_roast_batch(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_post_blend(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_post_packaging(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_reserve_finished(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_post_shipment(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_receive_return_qc(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.r82_resolve_return_qc(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'r82_post_goods_receipt','r82_reverse_goods_receipt','r82_release_green_quality',
    'r82_reserve_green','r82_release_green_reservation','r82_roast_issue','r82_roast_return',
    'r82_finish_roast_batch','r82_post_blend','r82_post_packaging','r82_reserve_finished',
    'r82_post_shipment','r82_receive_return_qc','r82_resolve_return_qc'
  ]
  loop
    execute format('revoke all on function public.%I(uuid, jsonb) from public', fn);
    execute format('grant execute on function public.%I(uuid, jsonb) to authenticated', fn);
  end loop;
end $$;
