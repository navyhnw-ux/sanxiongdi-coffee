-- Shared mobile/Web production transactions. No real rows are rewritten by migration.
create or replace function private.staff_positive_int(p_value jsonb, p_allow_zero boolean default false)
returns int language plpgsql immutable set search_path='' as $$
declare v int;
begin
  if jsonb_typeof(p_value) is distinct from 'number' or p_value::text !~ '^[0-9]{1,8}$' then raise exception 'INVALID_INPUT'; end if;
  v:=p_value::text::int;
  if v>10000000 or (not p_allow_zero and v=0) then raise exception 'INVALID_INPUT'; end if;
  return v;
end;
$$;

create or replace function private.staff_production_v1(p_studio_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a text:=p_payload->>'operation'; k text:=p_payload->>'idempotencyKey';
  p jsonb:=p_payload-'ownerId'; cached jsonb; result jsonb;
  own uuid; b public.roast_batches; i public.roast_batch_inputs; l public.roasted_lots;
  recipe public.recipes; version public.recipe_versions; bom public.packaging_boms;
  ing public.recipe_ingredients; mat public.packaging_materials; sku public.skus;
  line jsonb; lines jsonb; item record; n int:=0; qty int; net int; outg int; loss int; bags int; targetbags int;
  total int; ratio int; allocated int:=0; cnt int; cost int; coffeecost bigint:=0; materialcost bigint:=0;
  matqty numeric; runid text:=gen_random_uuid()::text; outid text:=gen_random_uuid()::text; anchor text;
  entityid text; entitytype text; title text; reason text; v_source text; docid text; nowat timestamptz:=now();
  tpl public.cupping_template_versions; attr jsonb; score numeric; scoretotal numeric:=0; decision text;
  bal public.inventory_balances; v_code text; v_label text; eventtime timestamptz;
begin
  perform private.r82_require_writer(p_studio_id);
  if a is null or k is null or k !~ '^[A-Za-z0-9._:-]{8,128}$' or length(p::text)>50000 then raise exception 'INVALID_INPUT'; end if;
  select data_owner_id into own from public.studios where id=p_studio_id;
  if own is null then raise exception 'NOT_FOUND'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_studio_id::text||':staff-production:'||k,0));
  cached:=private.r82_idempotent_get(p_studio_id,'staff_production',k);
  if cached is not null then
    if cached->'request' is distinct from p then raise exception 'CONFLICT_IDEMPOTENCY_KEY'; end if;
    return (cached->'result')||jsonb_build_object('idempotent',true);
  end if;
  reason:=nullif(btrim(p->>'lossReason'),'');
  if length(coalesce(reason,''))>2000 then raise exception 'INVALID_INPUT'; end if;

  if a='createRoast' then
    lines:=p->'lines';
    if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'INVALID_INPUT'; end if;
    net:=0;
    for line in select value from jsonb_array_elements(lines) loop
      qty:=private.staff_positive_int(line->'plannedGrams');
      if not exists(select 1 from public.green_bean_lots where studio_id=p_studio_id and owner_id=own and id=line->>'greenBeanLotId')
        or not exists(select 1 from public.locations where studio_id=p_studio_id and owner_id=own and id=line->>'locationId') then raise exception 'NOT_FOUND'; end if;
      net:=net+qty;
    end loop;
    if net>10000000 then raise exception 'INVALID_INPUT'; end if;
    if p->>'machineId' is not null and not exists(select 1 from public.roaster_machines where studio_id=p_studio_id and owner_id=own and id=p->>'machineId') then raise exception 'NOT_FOUND'; end if;
    insert into public.roast_batches(id,studio_id,owner_id,batch_code,status,planned_input_grams,machine_id,target_notes,operator_name)
      values(runid,p_studio_id,own,'RB-'||upper(substr(runid,1,12)),'draft',net,p->>'machineId',left(p->>'notes',2000),left(p->>'operatorName',120));
    for line in select value from jsonb_array_elements(lines) loop
      n:=n+1;
      insert into public.roast_batch_inputs(id,studio_id,roast_batch_id,line_no,green_bean_lot_id,location_id,planned_grams)
        values(gen_random_uuid()::text,p_studio_id,runid,n,line->>'greenBeanLotId',line->>'locationId',private.staff_positive_int(line->'plannedGrams'));
    end loop;
    entityid:=runid;entitytype:='roast_batch';
    result:=jsonb_build_object('batchId',runid,'status','draft');
  elsif a in ('startRoast','roastEvent','finishRoast','returnRoast','cancelRoast') then
    select * into b from public.roast_batches where studio_id=p_studio_id and owner_id=own and id=p->>'batchId' for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    perform id from public.roast_batch_inputs where roast_batch_id=b.id order by id for update;
    if exists(select 1 from public.roast_batch_inputs where roast_batch_id=b.id and studio_id is distinct from p_studio_id) then raise exception 'CONFLICT'; end if;
    select coalesce(sum(issued_grams-returned_grams),0)::int into net from public.roast_batch_inputs where roast_batch_id=b.id and studio_id=p_studio_id;
    entityid:=b.id;entitytype:='roast_batch';
    if a='startRoast' then
      if b.status<>'ready' or net<=0 then raise exception 'CONFLICT'; end if;
      update public.roast_batches set status='roasting',updated_at=nowat where id=b.id;
      result:=jsonb_build_object('batchId',b.id,'status','roasting');
    elsif a='roastEvent' then
      v_source:=p->>'eventType';
      if b.status not in ('roasting','awaiting_review') or v_source not in ('charge','tp','yellow','fcs','fce','drop') then raise exception 'CONFLICT'; end if;
      if exists(select 1 from public.roast_batch_events where roast_batch_id=b.id and studio_id=p_studio_id and event_type=v_source) then raise exception 'CONFLICT'; end if;
      eventtime:=coalesce((p->>'occurredAt')::timestamptz,nowat);
      if eventtime>nowat+interval '1 minute' or eventtime<b.created_at then raise exception 'INVALID_INPUT'; end if;
      insert into public.roast_batch_events(id,studio_id,roast_batch_id,event_type,occurred_at,source,notes)
        values(gen_random_uuid()::text,p_studio_id,b.id,v_source,eventtime,'manual',left(p->>'notes',2000));
      result:=jsonb_build_object('batchId',b.id,'status',b.status,'eventType',v_source);
    elsif a='returnRoast' then
      qty:=private.staff_positive_int(p->'quantityGrams');
      select * into i from public.roast_batch_inputs where studio_id=p_studio_id and roast_batch_id=b.id and id=p->>'inputLineId';
      if not found then raise exception 'NOT_FOUND'; end if;
      if b.status not in ('ready','roasting','awaiting_review') or i.issue_document_id is null or qty>i.issued_grams-i.returned_grams or net-qty<coalesce(b.actual_input_grams,0) then raise exception 'CONFLICT'; end if;
      if not exists(select 1 from public.inventory_documents d join public.inventory_document_lines dl on dl.document_id=d.id where d.id=i.issue_document_id and d.studio_id=p_studio_id and d.owner_id=own and d.status='posted' and d.document_type='roast_issue' and dl.studio_id=p_studio_id and dl.green_bean_lot_id=i.green_bean_lot_id and dl.location_id=i.location_id) then raise exception 'CONFLICT'; end if;
      bal:=private.r82_lock_balance(p_studio_id,i.green_bean_lot_id,i.location_id,own);
      bal:=private.r82_apply_green_mutation(bal,'return_in',qty);
      perform private.r82_persist_balance(bal);
      docid:=gen_random_uuid()::text;
      insert into public.inventory_documents(id,studio_id,owner_id,document_type,status,idempotency_key,reference_document_id,posted_at)
        values(docid,p_studio_id,own,'roast_return','posted',docid,i.issue_document_id,nowat);
      v_source:=gen_random_uuid()::text;
      insert into public.inventory_document_lines(id,studio_id,document_id,line_no,green_bean_lot_id,location_id,quantity_grams,quality_status,currency_code)
        values(v_source,p_studio_id,docid,1,i.green_bean_lot_id,i.location_id,qty,'released','CNY');
      insert into public.inventory_movements(id,studio_id,owner_id,document_id,document_line_id,green_bean_lot_id,location_id,movement_type,quantity_grams,quality_status,direction,balance_after_on_hand)
        values(gen_random_uuid()::text,p_studio_id,own,docid,v_source,i.green_bean_lot_id,i.location_id,'roast_return',qty,'released','in',bal.on_hand_grams);
      update public.roast_batch_inputs set returned_grams=returned_grams+qty where id=i.id;
      result:=jsonb_build_object('batchId',b.id,'documentId',docid,'status',b.status);
    elsif a='cancelRoast' then
      if b.status not in ('draft','ready','roasting','awaiting_review') or net<>0 then raise exception 'CONFLICT'; end if;
      update public.roast_batches set status='cancelled',cancel_reason=left(p->>'notes',2000),updated_at=nowat where id=b.id;
      result:=jsonb_build_object('batchId',b.id,'status','cancelled');
    else
      if b.status not in ('roasting','awaiting_review') or b.roasted_lot_id is not null then raise exception 'CONFLICT'; end if;
      qty:=private.staff_positive_int(p->'actualInputGrams'); outg:=private.staff_positive_int(p->'dropOutputGrams');
      if qty<>net or outg>qty or (qty>outg and reason is null) then raise exception 'INVALID_INPUT'; end if;
      if not exists(select 1 from public.roast_batch_events c join public.roast_batch_events d on d.roast_batch_id=c.roast_batch_id where c.roast_batch_id=b.id and c.studio_id=p_studio_id and d.studio_id=p_studio_id and c.event_type='charge' and d.event_type='drop' and d.occurred_at>=c.occurred_at) then raise exception 'CONFLICT'; end if;
      if exists(select 1 from public.roasted_lots where roast_batch_id=b.id and studio_id=p_studio_id and measure_point is distinct from 'blend_post') then raise exception 'CONFLICT'; end if;
      v_source:=coalesce(p->>'outputMeasurePoint','drop_hot');
      if v_source not in ('drop_hot','cooled') then raise exception 'INVALID_INPUT'; end if;
      insert into public.roasted_lots(id,studio_id,owner_id,roast_batch_id,lot_code,quality_status,on_hand_grams,measure_point)
        values(outid,p_studio_id,own,b.id,'RL-'||upper(substr(outid,1,12)),'pending',outg,v_source);
      update public.roast_batches set status='completed',actual_input_grams=qty,drop_output_grams=outg,loss_grams=qty-outg,loss_reason=reason,
        output_measure_point=v_source,roasted_lot_id=outid,updated_at=nowat where id=b.id;
      result:=jsonb_build_object('batchId',b.id,'roastedLotId',outid,'status','completed');
    end if;
  elsif a='releaseGreen' then
    qty:=private.staff_positive_int(p->'quantityGrams');
    if not exists(select 1 from public.green_bean_lots where studio_id=p_studio_id and owner_id=own and id=p->>'greenBeanLotId') or
       not exists(select 1 from public.locations where studio_id=p_studio_id and owner_id=own and id=p->>'locationId') then raise exception 'NOT_FOUND'; end if;
    result:=public.r82_release_green_quality(p_studio_id,jsonb_build_object('ownerId',own,'greenBeanLotId',p->>'greenBeanLotId','locationId',p->>'locationId','quantityGrams',qty,'idempotencyKey','staff-green:'||runid));
    entityid:=p->>'greenBeanLotId';entitytype:='green_bean_lot';
  elsif a='cupRoast' then
    select * into l from public.roasted_lots where studio_id=p_studio_id and owner_id=own and id=p->>'roastedLotId' for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    select tv.* into tpl from public.cupping_template_versions tv join public.cupping_templates t on t.id=tv.template_id
      where tv.id=p->>'templateVersionId' and tv.studio_id=p_studio_id and t.studio_id=p_studio_id and t.owner_id=own and tv.is_active;
    if not found then raise exception 'NOT_FOUND'; end if;
    decision:=p->>'decision'; lines:=p->'scores';
    if decision is null or decision not in ('retest','released','quarantined','rejected','keep_pending') or
       p->'confirm' is distinct from 'true'::jsonb or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 50 then raise exception 'INVALID_INPUT'; end if;
    if (select count(distinct x.value->>'attributeKey') from jsonb_array_elements(lines) x)<>jsonb_array_length(lines) then raise exception 'INVALID_INPUT'; end if;
    for line in select value from jsonb_array_elements(lines) loop
      select value into attr from jsonb_array_elements(tpl.attributes_json::jsonb) a where value->>'key'=line->>'attributeKey';
      if not found or jsonb_typeof(line->'score') is distinct from 'number' then raise exception 'INVALID_INPUT'; end if;
      score:=(line->>'score')::numeric;
      if score<(attr->>'min')::numeric or score>(attr->>'max')::numeric or (attr->>'step')::numeric<=0 or
        abs((score-(attr->>'min')::numeric)/(attr->>'step')::numeric-round((score-(attr->>'min')::numeric)/(attr->>'step')::numeric))>0.000001 then raise exception 'INVALID_INPUT'; end if;
      scoretotal:=scoretotal+score;
    end loop;
    -- Require a complete template before mobile release; no synthetic scores.
    if decision='released' and jsonb_array_length(lines)<>jsonb_array_length(tpl.attributes_json::jsonb) then raise exception 'QUALITY_BLOCKED'; end if;
    insert into public.cupping_sessions(id,studio_id,owner_id,roasted_lot_id,roast_batch_id,template_version_id,status,cupper_name,brew_notes,total_score,quality_decision,quality_applied,previous_quality_status,applied_quality_status,is_demo,submitted_at)
      values(runid,p_studio_id,own,l.id,l.roast_batch_id,tpl.id,'submitted',left(p->>'cupperName',120),left(p->>'notes',2000),scoretotal,decision,
        decision<>'keep_pending' and decision<>l.quality_status,case when decision<>'keep_pending' and decision<>l.quality_status then l.quality_status end,
        case when decision<>'keep_pending' and decision<>l.quality_status then decision end,false,nowat);
    insert into public.cupping_scores(id,studio_id,session_id,attribute_key,score)
      select gen_random_uuid()::text,p_studio_id,runid,value->>'attributeKey',(value->>'score')::numeric from jsonb_array_elements(lines);
    if decision<>'keep_pending' then update public.roasted_lots set quality_status=decision,updated_at=nowat where id=l.id and studio_id=p_studio_id; end if;
    entityid:=runid;entitytype:='cupping_session';result:=jsonb_build_object('sessionId',runid,'roastedLotId',l.id,'status',case when decision='keep_pending' then l.quality_status else decision end);
  elsif a='releaseFinished' then
    if p->'confirm' is distinct from 'true'::jsonb then raise exception 'INVALID_INPUT'; end if;
    if not exists(select 1 from public.finished_lots where id=p->>'finishedLotId' and studio_id=p_studio_id and owner_id=own) then raise exception 'NOT_FOUND'; end if;
    result:=public.r82_release_finished_quality(p_studio_id,jsonb_build_object('finishedLotId',p->>'finishedLotId'));
    entityid:=p->>'finishedLotId';entitytype:='finished_lot';
  elsif a='createRecipeVersion' then
    if not private.has_studio_role(p_studio_id,array['owner','manager']) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
    select * into recipe from public.recipes where studio_id=p_studio_id and owner_id=own and id=p->>'recipeId' for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    lines:=p->'lines'; v_label:=btrim(p->>'label'); qty:=private.staff_positive_int(p->'baseWeight');
    if v_label is null or length(v_label) not between 1 and 40 or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 30 then raise exception 'INVALID_INPUT'; end if;
    if exists(select 1 from public.recipe_versions where recipe_id=recipe.id and version_label=v_label) then raise exception 'CONFLICT'; end if;
    if recipe.production_mode not in ('single_origin','pre_roast_blend','post_roast_blend') then raise exception 'INVALID_INPUT'; end if;
    if recipe.production_mode='single_origin' and jsonb_array_length(lines)<>1 then raise exception 'INVALID_INPUT'; end if;
    insert into public.recipe_versions(id,studio_id,recipe_id,version_label,status,base_weight_grams,ratio_tolerance_bps,notes)
      values(runid,p_studio_id,recipe.id,v_label,'draft',qty,0,left(p->>'notes',2000));
    ratio:=0;
    for line in select value from jsonb_array_elements(lines) loop
      n:=n+1; total:=private.staff_positive_int(line->'ratioBps'); ratio:=ratio+total;
      v_source:=case when recipe.production_mode='post_roast_blend' then 'roasted_lot' else 'green_lot' end;
      if length(coalesce(btrim(line->>'name'),'')) not between 1 and 120 or total>10000 then raise exception 'INVALID_INPUT'; end if;
      -- A version may describe an ingredient generically; actual lots are selected at production.
      insert into public.recipe_ingredients(id,studio_id,recipe_version_id,line_no,ingredient_kind,display_name,target_ratio_bps)
        values(gen_random_uuid()::text,p_studio_id,runid,n,v_source,btrim(line->>'name'),total);
    end loop;
    if ratio<>10000 then raise exception 'INVALID_INPUT'; end if;
    entityid:=runid;entitytype:='recipe_version';result:=jsonb_build_object('versionId',runid,'status','draft');
  elsif a='publishRecipeVersion' then
    if not private.has_studio_role(p_studio_id,array['owner','manager']) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
    select v.* into version from public.recipe_versions v join public.recipes r on r.id=v.recipe_id where v.id=p->>'versionId' and v.studio_id=p_studio_id and r.studio_id=p_studio_id and r.owner_id=own for update of v;
    if not found then raise exception 'NOT_FOUND'; end if;
    if version.status<>'draft' then raise exception 'CONFLICT'; end if;
    select count(*),coalesce(sum(target_ratio_bps),0)::int into cnt,ratio from public.recipe_ingredients where studio_id=p_studio_id and recipe_version_id=version.id;
    select * into recipe from public.recipes where id=version.recipe_id and studio_id=p_studio_id and owner_id=own;
    if cnt=0 or ratio<>10000 or recipe.production_mode not in ('single_origin','pre_roast_blend','post_roast_blend') or
      (recipe.production_mode='single_origin' and cnt<>1) or exists(select 1 from public.recipe_ingredients where recipe_version_id=version.id and
        (studio_id is distinct from p_studio_id or ingredient_kind<>case when recipe.production_mode='post_roast_blend' then 'roasted_lot' else 'green_lot' end)) then raise exception 'INVALID_INPUT'; end if;
    update public.recipe_versions set status='published',published_at=nowat,updated_at=nowat where id=version.id;
    entityid:=version.id;entitytype:='recipe_version';result:=jsonb_build_object('versionId',version.id,'status','published');
  elsif a in ('blend','package') then
    title:=btrim(p->>'title');
    if length(coalesce(title,'')) not between 1 and 120 then raise exception 'INVALID_INPUT'; end if;
    if a='blend' then
      select v.* into version from public.recipe_versions v join public.recipes r on r.id=v.recipe_id where v.id=p->>'recipeVersionId' and v.studio_id=p_studio_id and r.studio_id=p_studio_id and r.owner_id=own and r.production_mode='post_roast_blend' for share of v;
      if not found or version.status<>'published' then raise exception 'CONFLICT'; end if;
      outg:=private.staff_positive_int(p->'targetInputGrams'); lines:=p->'lots';
      select count(*),coalesce(sum(target_ratio_bps),0)::int into cnt,ratio from public.recipe_ingredients where studio_id=p_studio_id and recipe_version_id=version.id and ingredient_kind='roasted_lot';
      if cnt not between 1 and 100 or abs(ratio-10000)>version.ratio_tolerance_bps or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines)<>cnt or exists(select 1 from public.recipe_ingredients where recipe_version_id=version.id and (studio_id is distinct from p_studio_id or ingredient_kind<>'roasted_lot')) then raise exception 'INVALID_INPUT'; end if;
      -- Same rounding as calculateBlendIngredientPlan; final line absorbs remainder.
      n:=0;
      for ing in select * from public.recipe_ingredients where recipe_version_id=version.id and studio_id=p_studio_id order by line_no loop
        qty:=case when n=cnt-1 then outg-allocated else round(outg::numeric*ing.target_ratio_bps/10000)::int end;
        if qty<=0 then raise exception 'INVALID_INPUT'; end if;
        lines:=jsonb_set(lines,array[n::text,'quantityGrams'],to_jsonb(qty),true);
        allocated:=allocated+qty; n:=n+1;
      end loop;
      v_code:='PR-BLEND-'||upper(substr(runid,1,12)); loss:=0;
    else
      select * into bom from public.packaging_boms where id=p->>'packagingBomId' and studio_id=p_studio_id and owner_id=own for share;
      if not found then raise exception 'NOT_FOUND'; end if;
      select * into sku from public.skus where id=bom.sku_id and studio_id=p_studio_id and owner_id=own;
      if not found or sku.net_weight_grams<>bom.net_weight_grams then raise exception 'CONFLICT'; end if;
      select * into version from public.recipe_versions where id=bom.recipe_version_id and studio_id=p_studio_id for share;
      if not found or version.status<>'published' then raise exception 'CONFLICT'; end if;
      targetbags:=private.staff_positive_int(p->'targetBags'); bags:=private.staff_positive_int(p->'goodBags');
      loss:=private.staff_positive_int(coalesce(p->'lossGrams','0'::jsonb),true);
      if bags>targetbags or bags::bigint*bom.net_weight_grams>10000000 then raise exception 'INVALID_INPUT'; end if;
      outg:=bags*bom.net_weight_grams;
      if loss>floor(outg::numeric*bom.allowed_loss_bps/10000) or (loss>0 and reason is null) then raise exception 'INVALID_INPUT'; end if;
      lines:=p->'roastedLotInputs';
      if lines is null or lines='null'::jsonb then lines:=jsonb_build_array(jsonb_build_object('roastedLotId',p->>'roastedLotId','quantityGrams',outg+loss,'unitCostPerGramMinor',p->'roastedUnitCostPerGramMinor')); end if;
      if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'INVALID_INPUT'; end if;
      if (select sum(private.staff_positive_int(x.value->'quantityGrams')) from jsonb_array_elements(lines) x)<>outg+loss then raise exception 'INVALID_INPUT'; end if;
      if not exists(select 1 from public.packaging_bom_lines where packaging_bom_id=bom.id and studio_id=p_studio_id) or
         exists(select 1 from public.packaging_bom_lines where packaging_bom_id=bom.id and (studio_id is distinct from p_studio_id or quantity_per_bag<=0)) then raise exception 'INVALID_INPUT'; end if;
      v_code:='PR-PACK-'||upper(substr(runid,1,12));
    end if;
    if exists(select 1 from jsonb_array_elements(lines) x where coalesce(x.value->>'roastedLotId','')='') or
      (select count(distinct x.value->>'roastedLotId') from jsonb_array_elements(lines) x)<>jsonb_array_length(lines) then raise exception 'INVALID_INPUT'; end if;
    -- Lock every source in one deterministic order; all writes rollback on any failure.
    perform id from public.roasted_lots where studio_id=p_studio_id and owner_id=own and id in (select x.value->>'roastedLotId' from jsonb_array_elements(lines) x) order by id for update;
    insert into public.production_runs(id,studio_id,owner_id,run_type,status,recipe_version_id,packaging_bom_id,code,title,target_input_grams,target_bags,loss_grams,loss_reason,idempotency_key,currency_code,is_demo)
      values(runid,p_studio_id,own,case when a='blend' then 'blend_post' else 'packaging' end,'draft',version.id,case when a='package' then bom.id end,v_code,title,outg+loss,targetbags,loss,reason,'staff:'||k,'CNY',false);
    n:=0;
    for line in select value from jsonb_array_elements(lines) loop
      n:=n+1; qty:=private.staff_positive_int(line->'quantityGrams');
      select * into l from public.roasted_lots where studio_id=p_studio_id and owner_id=own and id=line->>'roastedLotId';
      if not found then raise exception 'NOT_FOUND'; end if;
      if l.quality_status<>'released' then raise exception 'QUALITY_BLOCKED'; end if;
      if l.on_hand_grams<qty then raise exception 'INSUFFICIENT_STOCK'; end if;
      if a='blend' then
        select * into ing from public.recipe_ingredients where studio_id=p_studio_id and recipe_version_id=version.id order by line_no offset n-1 limit 1;
        if ing.roasted_lot_id is not null and ing.roasted_lot_id<>l.id then raise exception 'INVALID_INPUT'; end if;
      end if;
      cost:=null;
      if line->'unitCostPerGramMinor' is not null and line->'unitCostPerGramMinor'<>'null'::jsonb then cost:=private.staff_positive_int(line->'unitCostPerGramMinor',true);
      else
        select po.unit_cost_minor into cost from public.production_outputs po join public.production_runs pr on pr.id=po.production_run_id
          where po.studio_id=p_studio_id and pr.studio_id=p_studio_id and pr.owner_id=own and po.roasted_lot_id=l.id and po.output_kind='roasted_blend' and pr.status='completed' order by pr.completed_at desc limit 1;
        if cost is null then
          select case when count(*)>0 and count(dl.unit_cost_per_gram_minor)=count(*) and bool_and(coalesce(dl.currency_code,'CNY')='CNY') then round(sum((rbi.issued_grams-rbi.returned_grams)::numeric*dl.unit_cost_per_gram_minor)/nullif(rb.drop_output_grams,0))::int end
          into cost from public.roast_batches rb join public.roast_batch_inputs rbi on rbi.roast_batch_id=rb.id and rbi.studio_id=p_studio_id left join public.inventory_document_lines dl on dl.document_id=rbi.issue_document_id and dl.studio_id=p_studio_id and dl.green_bean_lot_id=rbi.green_bean_lot_id and dl.location_id=rbi.location_id where rb.id=l.roast_batch_id and rb.studio_id=p_studio_id and rb.owner_id=own group by rb.drop_output_grams;
        end if;
      end if;
      if cost is null or cost<0 then raise exception 'INVALID_INPUT: COST_UNAVAILABLE'; end if;
      coffeecost:=coffeecost+qty::bigint*cost;
      if coffeecost>2147483647 then raise exception 'INVALID_INPUT'; end if;
      if anchor is null then anchor:=l.roast_batch_id; end if;
      update public.roasted_lots set on_hand_grams=on_hand_grams-qty,updated_at=nowat where id=l.id and studio_id=p_studio_id;
      insert into public.production_inputs(id,studio_id,production_run_id,line_no,input_kind,display_name,roasted_lot_id,quantity_grams,unit_cost_minor,currency_code)
        values(gen_random_uuid()::text,p_studio_id,runid,n,'roasted_lot',l.lot_code,l.id,qty,cost,'CNY');
    end loop;
    if a='package' then
      -- Aggregate duplicate BOM rows before checking materials, never trust client counts.
      for item in select material_code, sum(quantity_per_bag)::numeric*bags needed,min(unit) unit,count(distinct unit) units from public.packaging_bom_lines where packaging_bom_id=bom.id and studio_id=p_studio_id group by material_code order by material_code loop
        if item.needed<=0 or item.units<>1 then raise exception 'INVALID_INPUT'; end if;
        select * into mat from public.packaging_materials where studio_id=p_studio_id and owner_id=own and code=item.material_code for update;
        if not found or mat.unit<>item.unit or mat.currency_code<>'CNY' then raise exception 'NOT_FOUND'; end if;
        if mat.on_hand_qty<item.needed then raise exception 'INSUFFICIENT_STOCK'; end if;
        matqty:=item.needed; materialcost:=materialcost+round(matqty*mat.unit_cost_minor);
        if coffeecost+materialcost>2147483647 then raise exception 'INVALID_INPUT'; end if;
        update public.packaging_materials set on_hand_qty=on_hand_qty-matqty,updated_at=nowat where id=mat.id and studio_id=p_studio_id;
        n:=n+1;
        insert into public.production_inputs(id,studio_id,production_run_id,line_no,input_kind,display_name,packaging_material_id,quantity_count,unit_cost_minor,currency_code)
          values(gen_random_uuid()::text,p_studio_id,runid,n,'packaging_material',mat.name,mat.id,matqty,mat.unit_cost_minor,'CNY');
      end loop;
      total:=(coffeecost+materialcost)::int;
      insert into public.finished_lots(id,studio_id,owner_id,sku_id,lot_code,quality_status,on_hand_bags,pending_bags,released_bags,reserved_bags,rejected_bags,quarantined_bags,unit_cost_per_bag_minor,currency_code,production_run_id,is_demo)
        values(outid,p_studio_id,own,bom.sku_id,'FG-'||upper(substr(outid,1,12)),'pending',bags,bags,0,0,0,0,round(total::numeric/bags)::int,'CNY',runid,false);
      insert into public.production_outputs(id,studio_id,production_run_id,line_no,output_kind,display_name,finished_lot_id,quantity_bags,quantity_grams,unit_cost_minor,currency_code)
        values(gen_random_uuid()::text,p_studio_id,runid,1,'finished_goods',v_code,outid,bags,outg,round(total::numeric/bags)::int,'CNY');
      insert into public.cost_entries(id,studio_id,owner_id,production_run_id,kind,amount_minor,currency_code)
        values(gen_random_uuid()::text,p_studio_id,own,runid,'roast_coffee',coffeecost,'CNY'),(gen_random_uuid()::text,p_studio_id,own,runid,'packaging_material',materialcost,'CNY');
    else
      total:=coffeecost::int;
      insert into public.roasted_lots(id,studio_id,owner_id,roast_batch_id,lot_code,quality_status,on_hand_grams,measure_point)
        values(outid,p_studio_id,own,anchor,'RL-BLEND-'||upper(substr(outid,1,12)),'pending',outg,'blend_post');
      insert into public.production_outputs(id,studio_id,production_run_id,line_no,output_kind,display_name,roasted_lot_id,quantity_grams,unit_cost_minor,currency_code)
        values(gen_random_uuid()::text,p_studio_id,runid,1,'roasted_blend',v_code,outid,outg,round(total::numeric/outg)::int,'CNY');
      insert into public.cost_entries(id,studio_id,owner_id,production_run_id,kind,amount_minor,currency_code)
        values(gen_random_uuid()::text,p_studio_id,own,runid,'blend_input',total,'CNY');
    end if;
    update public.production_runs set status='completed',actual_good_output_grams=outg,actual_good_bags=bags,total_cost_minor=total,unit_cost_minor=round(total::numeric/outg)::int,completed_at=nowat,updated_at=nowat where id=runid;
    entityid:=runid;entitytype:='production_run';
    result:=jsonb_build_object('runId',runid,'status','completed','outputLotId',outid,'outputGrams',outg,'outputBags',bags);
  else raise exception 'INVALID_INPUT';
  end if;
  insert into public.audit_logs(id,studio_id,owner_id,action,entity_type,entity_id,details_json)
    values(gen_random_uuid()::text,p_studio_id,own,'staff.'||a,entitytype,entityid,jsonb_build_object('actorId',auth.uid(),'operation',a,'requestKey',k,'result',result));
  result:=result||jsonb_build_object('ok',true,'idempotent',false);
  perform private.r82_idempotent_put(p_studio_id,'staff_production',k,jsonb_build_object('request',p,'result',result));
  return result;
end;
$$;

create or replace function public.r82_staff_production(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.staff_production_v1(p_studio_id,p_payload);
$$;
revoke all on function private.staff_positive_int(jsonb,boolean), private.staff_production_v1(uuid,jsonb), public.r82_staff_production(uuid,jsonb) from public,anon;
grant execute on function private.staff_production_v1(uuid,jsonb),public.r82_staff_production(uuid,jsonb) to authenticated;
