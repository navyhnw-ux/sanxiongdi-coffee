-- Additive: shared transactional operations for Web and employee mini-program.
-- No data rewrite; all arguments are scoped to the authenticated studio.
create or replace function private.create_goods_receipt_v1(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key text := p_payload->>'idempotencyKey';
  v_action text := coalesce(p_payload->>'action','draft');
  v_notes text := nullif(btrim(p_payload->>'notes'),'');
  v_lines jsonb := p_payload->'lines';
  v_normal jsonb;
  v_existing jsonb;
  v_owner uuid;
  v_doc public.inventory_documents;
  v_result jsonb;
  v_replay boolean := false;
begin
  perform private.r82_require_writer(p_studio_id);
  if v_key is null or v_key !~ '^[A-Za-z0-9._:-]{8,128}$'
     or v_action not in ('draft','draft_and_post')
     or length(coalesce(v_notes,'')) > 2000
     or jsonb_typeof(v_lines) is distinct from 'array' then
    raise exception 'INVALID_INPUT';
  end if;
  if jsonb_array_length(v_lines) not between 1 and 100 then raise exception 'INVALID_INPUT'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_lines) x(line)
    where jsonb_typeof(line) is distinct from 'object'
       or coalesce(line->>'greenBeanLotId','') = ''
       or coalesce(line->>'locationId','') = ''
       or jsonb_typeof(line->'quantityGrams') is distinct from 'number'
       or coalesce(line->>'quantityGrams','') !~ '^[1-9][0-9]{0,7}$'
       or coalesce(line->>'qualityStatus','') not in ('pending','released','retest','quarantined','rejected')
       or (line->>'unitCostPerGramMinor' is not null and
          (jsonb_typeof(line->'unitCostPerGramMinor') is distinct from 'number' or line->>'unitCostPerGramMinor' !~ '^[0-9]{1,9}$'))
       or coalesce(line->>'currencyCode','CNY') !~ '^[A-Z]{3}$'
  ) then raise exception 'INVALID_INPUT'; end if;
  select owner_id into v_owner from public.green_bean_lots
    where id = v_lines->0->>'greenBeanLotId' and studio_id = p_studio_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_lines) x(line)
    where not exists (select 1 from public.green_bean_lots l where l.id = line->>'greenBeanLotId' and l.studio_id=p_studio_id and l.owner_id=v_owner)
       or not exists (select 1 from public.locations l where l.id = line->>'locationId' and l.studio_id=p_studio_id and l.owner_id=v_owner)
  ) then raise exception 'NOT_FOUND'; end if;
  select jsonb_agg(jsonb_build_object('greenBeanLotId',line->>'greenBeanLotId',
     'locationId',line->>'locationId','quantityGrams',(line->>'quantityGrams')::int,
     'qualityStatus',line->>'qualityStatus','unitCostPerGramMinor',(line->>'unitCostPerGramMinor')::int,
     'currencyCode',coalesce(line->>'currencyCode','CNY')) order by n)
    into v_normal from jsonb_array_elements(v_lines) with ordinality x(line,n);

  perform pg_advisory_xact_lock(hashtextextended(p_studio_id::text || ':receipt:' || v_key,0));
  select * into v_doc from public.inventory_documents where studio_id=p_studio_id and owner_id=v_owner
    and idempotency_key=v_key for update;
  if found then
    v_replay := true;
    if v_doc.document_type <> 'goods_receipt' or v_doc.status not in ('draft','posted')
       or nullif(btrim(v_doc.notes),'') is distinct from v_notes then raise exception 'CONFLICT_IDEMPOTENCY_KEY'; end if;
    if exists(select 1 from public.inventory_document_lines where document_id=v_doc.id and studio_id is distinct from p_studio_id)
      then raise exception 'CONFLICT'; end if;
    select jsonb_agg(jsonb_build_object('greenBeanLotId',green_bean_lot_id,'locationId',location_id,
      'quantityGrams',quantity_grams,'qualityStatus',quality_status,'unitCostPerGramMinor',unit_cost_per_gram_minor,
      'currencyCode',coalesce(currency_code,'CNY')) order by line_no)
      into v_existing from public.inventory_document_lines where document_id=v_doc.id and studio_id=p_studio_id;
    if v_existing is distinct from v_normal then raise exception 'CONFLICT_IDEMPOTENCY_KEY'; end if;
  else
    insert into public.inventory_documents(id,studio_id,owner_id,document_type,status,idempotency_key,notes)
      values(gen_random_uuid()::text,p_studio_id,v_owner,'goods_receipt','draft',v_key,v_notes) returning * into v_doc;
    insert into public.inventory_document_lines(id,studio_id,document_id,line_no,green_bean_lot_id,location_id,quantity_grams,quality_status,unit_cost_per_gram_minor,currency_code)
      select gen_random_uuid()::text,p_studio_id,v_doc.id,n,line->>'greenBeanLotId',line->>'locationId',
      (line->>'quantityGrams')::int,line->>'qualityStatus',(line->>'unitCostPerGramMinor')::int,line->>'currencyCode'
      from jsonb_array_elements(v_normal) with ordinality x(line,n);
    insert into public.audit_logs(id,studio_id,owner_id,action,entity_type,entity_id,details_json)
      values(gen_random_uuid()::text,p_studio_id,v_owner,'goods_receipt.create','inventory_document',v_doc.id,jsonb_build_object('actorId',auth.uid(),'lineCount',jsonb_array_length(v_normal)));
  end if;
  if v_action = 'draft_and_post' and v_doc.status='draft' then
    -- Lock affected balance keys in stable order before the canonical posting operation.
    perform private.r82_lock_balance(p_studio_id,x.lot,x.loc,v_owner)
      from (select distinct line->>'greenBeanLotId' lot,line->>'locationId' loc from jsonb_array_elements(v_normal) x(line)) x
      order by x.lot,x.loc;
    v_result := public.r82_post_goods_receipt(p_studio_id,jsonb_build_object('documentId',v_doc.id,'idempotencyKey','atomic-receipt:'||v_doc.id));
    select * into v_doc from public.inventory_documents where id=v_doc.id and studio_id=p_studio_id;
    if v_result->>'documentId' is distinct from v_doc.id or v_doc.status is distinct from 'posted' then raise exception 'CONFLICT'; end if;
    insert into public.audit_logs(id,studio_id,owner_id,action,entity_type,entity_id,details_json)
      values(gen_random_uuid()::text,p_studio_id,v_owner,'goods_receipt.post','inventory_document',v_doc.id,jsonb_build_object('actorId',auth.uid()));
  end if;
  return jsonb_build_object('ok',true,'documentId',v_doc.id,'status',v_doc.status,'posted',v_doc.status='posted','idempotent',v_replay,
    'document',jsonb_build_object('id',v_doc.id,'documentType',v_doc.document_type,'status',v_doc.status,
      'idempotencyKey',v_doc.idempotency_key,'notes',v_doc.notes,'postedAt',v_doc.posted_at,'createdAt',v_doc.created_at,'updatedAt',v_doc.updated_at),
    'lines',v_normal);
end;
$$;

create or replace function private.issue_roast_batch_v1(p_studio_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_batch public.roast_batches;
  v_line public.roast_batch_inputs;
  v_key text := p_payload->>'idempotencyKey';
  v_expected jsonb := p_payload->'expectedLines';
  v_plan jsonb;
  v_count int;
  v_bal public.inventory_balances;
  v_doc text;
  v_doc_line text;
begin
  perform private.r82_require_writer(p_studio_id);
  if v_key is null or v_key !~ '^[A-Za-z0-9._:-]{8,128}$' then raise exception 'INVALID_INPUT'; end if;
  select * into v_batch from public.roast_batches
    where id=p_payload->>'batchId' and studio_id=p_studio_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  -- Serialize concurrent issue and protect the plan while consuming it.
  perform id from public.roast_batch_inputs where roast_batch_id=v_batch.id order by id for update;
  if exists(select 1 from public.roast_batch_inputs i where i.roast_batch_id=v_batch.id and
     (i.studio_id is distinct from p_studio_id or i.planned_grams<=0 or
      not exists(select 1 from public.green_bean_lots l where l.id=i.green_bean_lot_id and l.studio_id=p_studio_id and l.owner_id=v_batch.owner_id) or
      not exists(select 1 from public.locations l where l.id=i.location_id and l.studio_id=p_studio_id and l.owner_id=v_batch.owner_id)))
    then raise exception 'CONFLICT'; end if;
  select count(*),jsonb_agg(jsonb_build_object('id',id,'grams',planned_grams) order by id)
    into v_count,v_plan from public.roast_batch_inputs where roast_batch_id=v_batch.id and studio_id=p_studio_id;
  if v_count not between 1 and 100 then raise exception 'INVALID_INPUT'; end if;
  if v_expected is not null then
    if jsonb_typeof(v_expected) is distinct from 'array' then raise exception 'INVALID_INPUT'; end if;
    if jsonb_array_length(v_expected) <> v_count then raise exception 'CONFLICT'; end if;
    if (select jsonb_agg(line order by line->>'id') from jsonb_array_elements(v_expected) x(line)) is distinct from v_plan
       then raise exception 'CONFLICT'; end if;
  end if;
  if v_batch.status in ('ready','roasting') and not exists(
      select 1 from public.roast_batch_inputs i where i.roast_batch_id=v_batch.id and
      (i.issued_grams<>i.planned_grams or i.issue_document_id is null or not exists(
        select 1 from public.inventory_documents d where d.id=i.issue_document_id and d.studio_id=p_studio_id and d.document_type='roast_issue' and d.status='posted')))
    then return jsonb_build_object('ok',true,'batchId',v_batch.id,'status',v_batch.status,'idempotent',true); end if;
  if v_batch.status <> 'draft' or exists(select 1 from public.roast_batch_inputs where roast_batch_id=v_batch.id
       and (issued_grams<>0 or returned_grams<>0 or issue_document_id is not null)) then raise exception 'CONFLICT'; end if;
  -- Stable lock/mutation order avoids deadlocks across different batches sharing lots.
  for v_line in select * from public.roast_batch_inputs where roast_batch_id=v_batch.id and studio_id=p_studio_id
                order by green_bean_lot_id,location_id,id loop
    v_bal := private.r82_lock_balance(p_studio_id,v_line.green_bean_lot_id,v_line.location_id,v_batch.owner_id);
    v_bal := private.r82_apply_green_mutation(v_bal,'issue_out',v_line.planned_grams);
    perform private.r82_persist_balance(v_bal);
    v_doc := gen_random_uuid()::text; v_doc_line := gen_random_uuid()::text;
    insert into public.inventory_documents(id,owner_id,studio_id,document_type,status,idempotency_key,notes,posted_at)
      values(v_doc,v_batch.owner_id,p_studio_id,'roast_issue','posted',v_doc,'烘焙领料 '||v_batch.batch_code||' #'||v_line.line_no,now());
    insert into public.inventory_document_lines(id,document_id,studio_id,line_no,green_bean_lot_id,location_id,quantity_grams,quality_status,currency_code)
      values(v_doc_line,v_doc,p_studio_id,1,v_line.green_bean_lot_id,v_line.location_id,v_line.planned_grams,'released','CNY');
    insert into public.inventory_movements(id,owner_id,studio_id,document_id,document_line_id,green_bean_lot_id,location_id,
      movement_type,quantity_grams,quality_status,direction,balance_after_on_hand,created_at)
      values(gen_random_uuid()::text,v_batch.owner_id,p_studio_id,v_doc,v_doc_line,v_line.green_bean_lot_id,v_line.location_id,
       'roast_issue',v_line.planned_grams,'released','out',v_bal.on_hand_grams,now());
    update public.roast_batch_inputs set issued_grams=planned_grams,issue_document_id=v_doc
      where id=v_line.id and studio_id=p_studio_id;
  end loop;
  update public.roast_batches set status='ready',updated_at=now() where id=v_batch.id and studio_id=p_studio_id;
  insert into public.audit_logs(id,studio_id,owner_id,action,entity_type,entity_id,details_json)
    values(gen_random_uuid()::text,p_studio_id,v_batch.owner_id,'roast_issue_confirm','roast_batch',v_batch.id,
      jsonb_build_object('actorId',auth.uid(),'idempotencyKey',v_key,'lineCount',v_count));
  return jsonb_build_object('ok',true,'batchId',v_batch.id,'status','ready','idempotent',false);
end;
$$;

-- Public RPCs are invokers; privileged implementations live in the non-exposed private schema.
create or replace function public.r82_create_goods_receipt(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.create_goods_receipt_v1(p_studio_id,p_payload);
$$;
create or replace function public.r82_issue_roast_batch(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.issue_roast_batch_v1(p_studio_id,p_payload);
$$;
revoke all on function private.create_goods_receipt_v1(uuid,jsonb),private.issue_roast_batch_v1(uuid,jsonb),
  public.r82_create_goods_receipt(uuid,jsonb),public.r82_issue_roast_batch(uuid,jsonb) from public,anon;
grant execute on function private.create_goods_receipt_v1(uuid,jsonb),private.issue_roast_batch_v1(uuid,jsonb),
  public.r82_create_goods_receipt(uuid,jsonb),public.r82_issue_roast_batch(uuid,jsonb) to authenticated;
