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
  v_unit_cost int;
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
    -- Capture an actual known landed price only when every posted receipt
    -- for this lot/location has the same CNY price. Unknown or mixed prices
    -- remain NULL; an operator must supply actual cost before downstream posting.
    select case when count(*)>0 and count(dl.unit_cost_per_gram_minor)=count(*)
      and count(distinct dl.unit_cost_per_gram_minor)=1 and bool_and(coalesce(dl.currency_code,'CNY')='CNY')
      then min(dl.unit_cost_per_gram_minor) end into v_unit_cost
      from public.inventory_document_lines dl join public.inventory_documents d on d.id=dl.document_id
      where d.studio_id=p_studio_id and dl.studio_id=p_studio_id and d.owner_id=v_batch.owner_id
        and d.document_type='goods_receipt' and d.status='posted'
        and dl.green_bean_lot_id=v_line.green_bean_lot_id and dl.location_id=v_line.location_id;
    v_doc := gen_random_uuid()::text; v_doc_line := gen_random_uuid()::text;
    insert into public.inventory_documents(id,owner_id,studio_id,document_type,status,idempotency_key,notes,posted_at)
      values(v_doc,v_batch.owner_id,p_studio_id,'roast_issue','posted',v_doc,'烘焙领料 '||v_batch.batch_code||' #'||v_line.line_no,now());
    insert into public.inventory_document_lines(id,document_id,studio_id,line_no,green_bean_lot_id,location_id,quantity_grams,quality_status,unit_cost_per_gram_minor,currency_code)
      values(v_doc_line,v_doc,p_studio_id,1,v_line.green_bean_lot_id,v_line.location_id,v_line.planned_grams,'released',v_unit_cost,'CNY');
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

revoke all on function private.issue_roast_batch_v1(uuid,jsonb) from public,anon;
grant execute on function private.issue_roast_batch_v1(uuid,jsonb) to authenticated;
