-- The replacement API must be deployed before retiring old raw client RPCs.
-- New Web/iPad/mini routes use issue_roast_batch and staff_production; old
-- direct inputs did not bind recipes, bill of materials or roast input lines.
revoke execute on function public.r82_post_blend(uuid,jsonb), public.r82_post_packaging(uuid,jsonb),
  public.r82_roast_issue(uuid,jsonb), public.r82_roast_return(uuid,jsonb), public.r82_finish_roast_batch(uuid,jsonb)
  from public,anon,authenticated;

create or replace function private.release_green_quality_checked_v1(p_studio_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  k text:=p_payload->>'idempotencyKey'; lot text:=p_payload->>'greenBeanLotId'; loc text:=p_payload->>'locationId';
  qty int; own uuid; v_bal public.inventory_balances; d text:=gen_random_uuid()::text; dl text:=gen_random_uuid()::text;
  cached jsonb; request jsonb; result jsonb;
begin
  perform private.r82_require_writer(p_studio_id);
  qty:=private.staff_positive_int(p_payload->'quantityGrams');
  if k is null or k !~ '^[A-Za-z0-9._:-]{8,128}$' then raise exception 'INVALID_INPUT';end if;
  select data_owner_id into own from public.studios where id=p_studio_id;
  if own is null or not exists(select 1 from public.green_bean_lots where id=lot and studio_id=p_studio_id and owner_id=own)
     or not exists(select 1 from public.locations where id=loc and studio_id=p_studio_id and owner_id=own) then raise exception 'NOT_FOUND';end if;
  request:=jsonb_build_object('greenBeanLotId',lot,'locationId',loc,'quantityGrams',qty);
  perform pg_advisory_xact_lock(hashtextextended(p_studio_id::text||':release-green:'||k,0));
  cached:=private.r82_idempotent_get(p_studio_id,'release_green_quality',k);
  if cached is not null then
    if cached->'request' is distinct from request then raise exception 'CONFLICT_IDEMPOTENCY_KEY';end if;
    return cached->'result'||jsonb_build_object('idempotent',true);
  end if;
  v_bal:=private.r82_lock_balance(p_studio_id,lot,loc,own);
  v_bal:=private.r82_apply_green_mutation(v_bal,'quality_release',qty);
  perform private.r82_persist_balance(v_bal);
  insert into public.inventory_documents(id,owner_id,studio_id,document_type,status,idempotency_key,posted_at)
    values(d,own,p_studio_id,'quality_release','posted',k,now());
  insert into public.inventory_document_lines(id,studio_id,document_id,line_no,green_bean_lot_id,location_id,quantity_grams,quality_status,currency_code)
    values(dl,p_studio_id,d,1,lot,loc,qty,'released','CNY');
  insert into public.inventory_movements(id,owner_id,studio_id,document_id,document_line_id,green_bean_lot_id,location_id,movement_type,quantity_grams,quality_status,direction,balance_after_on_hand)
    values(gen_random_uuid()::text,own,p_studio_id,d,dl,lot,loc,'quality_release',qty,'released','in',v_bal.on_hand_grams);
  insert into public.audit_logs(id,studio_id,owner_id,action,entity_type,entity_id,details_json)
    values(gen_random_uuid()::text,p_studio_id,own,'green_quality_release','inventory_document',d,jsonb_build_object('actorId',auth.uid(),'quantityGrams',qty));
  result:=jsonb_build_object('ok',true,'balanceId',v_bal.id,'documentId',d,'releasedQty',v_bal.released_qty,'idempotent',false);
  perform private.r82_idempotent_put(p_studio_id,'release_green_quality',k,jsonb_build_object('request',request,'result',result));
  return result;
end;
$$;
create or replace function public.r82_release_green_quality(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.release_green_quality_checked_v1(p_studio_id,p_payload);
$$;
revoke all on function private.release_green_quality_checked_v1(uuid,jsonb),public.r82_release_green_quality(uuid,jsonb) from public,anon;
grant execute on function private.release_green_quality_checked_v1(uuid,jsonb),public.r82_release_green_quality(uuid,jsonb) to authenticated;
