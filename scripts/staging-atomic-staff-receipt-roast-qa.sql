-- Staging only. The entire synthetic fixture lives in a rolled-back subtransaction.
do $qa$
declare
  u uuid := gen_random_uuid(); viewer uuid := gen_random_uuid(); vsess uuid := gen_random_uuid(); sess uuid := gen_random_uuid(); own uuid := gen_random_uuid(); foreign_studio uuid := gen_random_uuid();
  l text := 'qa-a-'||gen_random_uuid()::text; l2 text := 'qa-b-'||gen_random_uuid()::text;
  p text := gen_random_uuid()::text; s text := gen_random_uuid()::text; pos text := gen_random_uuid()::text;
  b text := gen_random_uuid()::text; i1 text := gen_random_uuid()::text; i2 text := gen_random_uuid()::text;
  req jsonb; r jsonb; d text; plan jsonb;
  k text := 'qa-'||gen_random_uuid()::text;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,role,aud)
      values(u,'qa-'||u::text||'@example.invalid',now(),now(),now(),'authenticated','authenticated'),(viewer,'qa-'||viewer::text||'@example.invalid',now(),now(),now(),'authenticated','authenticated');
    insert into auth.sessions(id,user_id,created_at,updated_at) values(sess,u,now(),now()),(vsess,viewer,now(),now());
    insert into public.studios(id,name,created_by,data_owner_id) values(own,'ROLLBACK QA ONLY',u,u),(foreign_studio,'ROLLBACK QA FOREIGN',viewer,viewer);
    insert into public.studio_members(studio_id,user_id,role,status) values(own,u,'owner','active'),(own,viewer,'viewer','active') on conflict do nothing;
    insert into private.studio_trials(studio_id,starts_at,ends_at) values(own,now(),now()+interval '1 day') on conflict do nothing;
    -- Only synthetic identity; never borrow a live user's session.
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',sess,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',u::text,true);
    insert into public.suppliers(id,studio_id,owner_id,name) values(s,own,u,'QA supplier');
    insert into public.green_bean_profiles(id,studio_id,owner_id,origin_country,name) values(p,own,u,'QA','QA coffee');
    insert into public.green_bean_lots(id,studio_id,owner_id,profile_id,supplier_id,supplier_lot_code)
      values(l,own,u,p,s,'QA-1'),(l2,own,u,p,s,'QA-2');
    insert into public.locations(id,studio_id,owner_id,code,name) values(pos,own,u,'QA','QA fixture');
    req:=jsonb_build_object('action','draft_and_post','idempotencyKey',k,'lines',jsonb_build_array(jsonb_build_object('greenBeanLotId',l,'locationId',pos,'quantityGrams',1000,'qualityStatus','released')));
    r:=public.r82_create_goods_receipt(own,req); d:=r->>'documentId';
    if r->>'status' <> 'posted' then raise exception 'QA receipt status'; end if;
    r:=public.r82_create_goods_receipt(own,req);
    if r->>'documentId' is distinct from d or (select on_hand_grams from public.inventory_balances where studio_id=own and green_bean_lot_id=l)<>1000 then raise exception 'QA duplicate receipt'; end if;
    begin
      perform public.r82_create_goods_receipt(own,jsonb_set(req,'{lines,0,quantityGrams}','1100'));
      raise exception 'QA expected idempotency rejection' using errcode='P7778';
    exception when raise_exception then if sqlerrm not like '%CONFLICT_IDEMPOTENCY_KEY%' then raise; end if; end;
    insert into public.roast_batches(id,studio_id,owner_id,batch_code,status,planned_input_grams) values(b,own,u,'QA-ROAST','draft',900);
    insert into public.roast_batch_inputs(id,studio_id,roast_batch_id,line_no,green_bean_lot_id,location_id,planned_grams)
      values(i1,own,b,1,l,pos,500),(i2,own,b,2,l2,pos,400);
    plan:=jsonb_build_array(jsonb_build_object('id',i1,'grams',500),jsonb_build_object('id',i2,'grams',400));
    begin
      perform public.r82_issue_roast_batch(own,jsonb_build_object('batchId',b,'idempotencyKey',k,'expectedLines',jsonb_set(plan,'{0,grams}','501')));
      raise exception 'QA expected changed plan rejection' using errcode='P7778';
    exception when raise_exception then if sqlerrm not like '%CONFLICT%' then raise; end if; end;
    begin
      perform public.r82_issue_roast_batch(own,jsonb_build_object('batchId',b,'idempotencyKey',k,'expectedLines',plan));
      raise exception 'QA expected insufficient stock' using errcode='P7778';
    exception when raise_exception then if sqlerrm not like '%INSUFFICIENT_STOCK%' then raise; end if; end;
    if (select on_hand_grams from public.inventory_balances where studio_id=own and green_bean_lot_id=l)<>1000
       or exists(select 1 from public.roast_batch_inputs where roast_batch_id=b and (issued_grams<>0 or issue_document_id is not null))
       or (select status from public.roast_batches where id=b)<>'draft' then raise exception 'QA incomplete rollback'; end if;
    perform public.r82_create_goods_receipt(own,jsonb_build_object('action','draft_and_post','idempotencyKey',k||'-2','lines',jsonb_build_array(jsonb_build_object('greenBeanLotId',l2,'locationId',pos,'quantityGrams',800,'qualityStatus','released'))));
    r:=public.r82_issue_roast_batch(own,jsonb_build_object('batchId',b,'idempotencyKey',k,'expectedLines',plan));
    if r->>'status' <> 'ready' then raise exception 'QA issue status'; end if;
    r:=public.r82_issue_roast_batch(own,jsonb_build_object('batchId',b,'idempotencyKey',k||'-retry','expectedLines',plan));
    if r->>'idempotent' <> 'true' or (select on_hand_grams from public.inventory_balances where studio_id=own and green_bean_lot_id=l)<>500 or (select on_hand_grams from public.inventory_balances where studio_id=own and green_bean_lot_id=l2)<>400
      then raise exception 'QA duplicate issue'; end if;
    begin
      perform public.r82_issue_roast_batch(foreign_studio,jsonb_build_object('batchId',b,'idempotencyKey',k,'expectedLines',plan));
      raise exception 'QA expected tenant rejection' using errcode='P7778';
    exception when insufficient_privilege then null; when no_data_found then null; end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'session_id',vsess,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',viewer::text,true);
    begin
      perform public.r82_create_goods_receipt(own,req);
      raise exception 'QA expected viewer rejection' using errcode='P7778';
    exception when insufficient_privilege then null; end;
    raise exception 'ROLLBACK_QA_SUCCESS' using errcode='P7777';
  exception when sqlstate 'P7777' then
    -- All inserted fixtures, ledger rows, auth claims and modifications are rolled back.
    null;
  end;
end
$qa$;
select 'PASS: receipt replay, conflicting key, full rollback on insufficient stock, two-line issue replay, tenant isolation and viewer guard; all fixture changes rolled back' as result;
