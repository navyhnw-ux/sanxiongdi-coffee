-- Staging only. The entire synthetic fixture lives in a rolled-back subtransaction.
do $qa$
declare
  u uuid := gen_random_uuid(); viewer uuid := gen_random_uuid(); vsess uuid := gen_random_uuid(); sess uuid := gen_random_uuid(); own uuid := gen_random_uuid(); foreign_studio uuid := gen_random_uuid();
  l text := 'qa-a-'||gen_random_uuid()::text; l2 text := 'qa-b-'||gen_random_uuid()::text;
  p text := gen_random_uuid()::text; s text := gen_random_uuid()::text; pos text := gen_random_uuid()::text;
  b text := gen_random_uuid()::text; i1 text := gen_random_uuid()::text; i2 text := gen_random_uuid()::text;
  req jsonb; r jsonb; d text; plan jsonb;
  lot1 text; lot2 text; blend text; prod text := gen_random_uuid()::text; recipe text:=gen_random_uuid()::text; ver text; sku text:=gen_random_uuid()::text; bom text:=gen_random_uuid()::text; mat text:=gen_random_uuid()::text; template text:=gen_random_uuid()::text; tv text:=gen_random_uuid()::text;
  k text := 'qa-'||gen_random_uuid()::text;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,role,aud)
      values(u,'qa-'||u::text||'@example.invalid',now(),now(),now(),'authenticated','authenticated'),(viewer,'qa-'||viewer::text||'@example.invalid',now(),now(),now(),'authenticated','authenticated');
    insert into auth.sessions(id,user_id,created_at,updated_at) values(sess,u,now(),now()),(vsess,viewer,now(),now());
    insert into public.studios(id,name,created_by,data_owner_id) values(own,'ROLLBACK QA ONLY',u,u),(foreign_studio,'ROLLBACK QA FOREIGN',viewer,viewer);
    insert into public.studio_members(studio_id,user_id,role,status) values(own,u,'owner','active'),(own,viewer,'viewer','active') on conflict do nothing;
    insert into private.studio_trials(studio_id,starts_at,ends_at) values(own,now(),now()+interval '1 day') on conflict do nothing;
    if has_function_privilege('authenticated','public.r82_post_blend(uuid,jsonb)','execute') or
       has_function_privilege('authenticated','public.r82_post_packaging(uuid,jsonb)','execute') or
       has_function_privilege('authenticated','public.r82_roast_issue(uuid,jsonb)','execute') or
       has_function_privilege('authenticated','public.r82_roast_return(uuid,jsonb)','execute') or
       has_function_privilege('authenticated','public.r82_finish_roast_batch(uuid,jsonb)','execute') or
       has_function_privilege('anon','public.r82_staff_production(uuid,jsonb)','execute') then raise exception 'QA raw client RPC remains accessible';end if;
    -- Only synthetic identity; never borrow a live user's session.
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',sess,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',u::text,true);
    insert into public.suppliers(id,studio_id,owner_id,name) values(s,own,u,'QA supplier');
    insert into public.green_bean_profiles(id,studio_id,owner_id,origin_country,name) values(p,own,u,'QA','QA coffee');
    insert into public.green_bean_lots(id,studio_id,owner_id,profile_id,supplier_id,supplier_lot_code)
      values(l,own,u,p,s,'QA-1'),(l2,own,u,p,s,'QA-2');
    insert into public.locations(id,studio_id,owner_id,code,name) values(pos,own,u,'QA','QA fixture');
    req:=jsonb_build_object('operation','createGreenLot','idempotencyKey',k||'-master','profileName','QA new coffee','originCountry','QA','supplierName','QA new supplier','lotCode','QA-new');
    r:=public.r82_staff_production(own,req);d:=r->>'greenBeanLotId';
    r:=public.r82_staff_production(own,req);
    if r->>'greenBeanLotId' is distinct from d or r->>'idempotent'<>'true' or exists(select 1 from public.inventory_balances where green_bean_lot_id=d) then raise exception 'QA green master replay';end if;
    req:=jsonb_build_object('operation','createRecipe','idempotencyKey',k||'-master-recipe','productName','QA new product','name','QA new recipe','mode','single_origin');
    r:=public.r82_staff_production(own,req);d:=r->>'recipeId';
    r:=public.r82_staff_production(own,req);
    if r->>'recipeId' is distinct from d or r->>'idempotent'<>'true' or (select production_mode from public.recipes where id=d)<>'single_origin' then raise exception 'QA recipe master replay';end if;
    req:=jsonb_build_object('action','draft_and_post','idempotencyKey',k,'lines',jsonb_build_array(jsonb_build_object('greenBeanLotId',l,'locationId',pos,'quantityGrams',1000,'qualityStatus','released','unitCostPerGramMinor',2)));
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
    perform public.r82_create_goods_receipt(own,jsonb_build_object('action','draft_and_post','idempotencyKey',k||'-2','lines',jsonb_build_array(jsonb_build_object('greenBeanLotId',l2,'locationId',pos,'quantityGrams',800,'qualityStatus','released','unitCostPerGramMinor',3))));
    r:=public.r82_issue_roast_batch(own,jsonb_build_object('batchId',b,'idempotencyKey',k,'expectedLines',plan));
    if r->>'status' <> 'ready' then raise exception 'QA issue status'; end if;
    r:=public.r82_issue_roast_batch(own,jsonb_build_object('batchId',b,'idempotencyKey',k||'-retry','expectedLines',plan));
    if r->>'idempotent' <> 'true' or (select on_hand_grams from public.inventory_balances where studio_id=own and green_bean_lot_id=l)<>500 or (select on_hand_grams from public.inventory_balances where studio_id=own and green_bean_lot_id=l2)<>400
      then raise exception 'QA duplicate issue'; end if;
    r:=public.r82_staff_production(own,jsonb_build_object('operation','createRoast','idempotencyKey',k||'-create','lines',jsonb_build_array(jsonb_build_object('greenBeanLotId',l,'locationId',pos,'plannedGrams',100))));
    if r->>'status'<>'draft' or (select planned_input_grams from public.roast_batches where id=r->>'batchId')<>100 then raise exception 'QA create roast';end if;
    perform public.r82_staff_production(own,jsonb_build_object('operation','cancelRoast','idempotencyKey',k||'-cancel','batchId',r->>'batchId'));
    perform public.r82_create_goods_receipt(own,jsonb_build_object('action','draft_and_post','idempotencyKey',k||'-pending','lines',jsonb_build_array(jsonb_build_object('greenBeanLotId',l,'locationId',pos,'quantityGrams',50,'qualityStatus','pending'))));
    perform public.r82_staff_production(own,jsonb_build_object('operation','releaseGreen','idempotencyKey',k||'-green','greenBeanLotId',l,'locationId',pos,'quantityGrams',50));
    if (select pending_qty from public.inventory_balances where studio_id=own and green_bean_lot_id=l)<>0 then raise exception 'QA green release';end if;
    r:=public.r82_staff_production(own,jsonb_build_object('operation','returnRoast','idempotencyKey',k||'-return','batchId',b,'inputLineId',i1,'quantityGrams',100));
    if (select returned_grams from public.roast_batch_inputs where id=i1)<>100 then raise exception 'QA return'; end if;
    r:=public.r82_staff_production(own,jsonb_build_object('operation','startRoast','idempotencyKey',k||'-start','batchId',b));
    perform public.r82_staff_production(own,jsonb_build_object('operation','roastEvent','idempotencyKey',k||'-charge','batchId',b,'eventType','charge'));
    perform public.r82_staff_production(own,jsonb_build_object('operation','roastEvent','idempotencyKey',k||'-drop','batchId',b,'eventType','drop'));
    req:=jsonb_build_object('operation','finishRoast','idempotencyKey',k||'-finish','batchId',b,'actualInputGrams',800,'dropOutputGrams',680,'lossReason','烘焙失重');
    r:=public.r82_staff_production(own,req);lot1:=r->>'roastedLotId';
    r:=public.r82_staff_production(own,req);
    if r->>'roastedLotId' is distinct from lot1 or r->>'idempotent'<>'true' or (select on_hand_grams from public.roasted_lots where id=lot1)<>680 then raise exception 'QA finish replay'; end if;
    begin
      perform public.r82_staff_production(own,jsonb_set(req,'{dropOutputGrams}','681'));
      raise exception 'QA expected changed payload rejection' using errcode='P7778';
    exception when raise_exception then if sqlerrm not like '%CONFLICT_IDEMPOTENCY_KEY%' then raise; end if; end;
    insert into public.cupping_templates(id,studio_id,owner_id,name,is_demo) values(template,own,u,'QA',false);
    insert into public.cupping_template_versions(id,studio_id,template_id,version_label,attributes_json,is_active)
      values(tv,own,template,'v1','[{"key":"flavor","labelZh":"风味","min":0,"max":10,"step":0.25}]',true);
    perform public.r82_staff_production(own,jsonb_build_object('operation','cupRoast','idempotencyKey',k||'-cup','roastedLotId',lot1,'templateVersionId',tv,'decision','released','confirm',true,'scores',jsonb_build_array(jsonb_build_object('attributeKey','flavor','score',8))));
    if (select quality_status from public.roasted_lots where id=lot1)<>'released' then raise exception 'QA cup release';end if;
    lot2:=gen_random_uuid()::text;
    insert into public.roasted_lots(id,studio_id,owner_id,roast_batch_id,lot_code,quality_status,on_hand_grams) values(lot2,own,u,b,'QA-LOT2','released',500);
    insert into public.products(id,studio_id,owner_id,code,name,is_demo) values(prod,own,u,'QA','QA',false);
    insert into public.recipes(id,studio_id,owner_id,product_id,code,name,production_mode,is_demo) values(recipe,own,u,prod,'QA','QA','post_roast_blend',false);
    r:=public.r82_staff_production(own,jsonb_build_object('operation','createRecipeVersion','idempotencyKey',k||'-version','recipeId',recipe,'baseWeight',1000,'label','v1','lines',jsonb_build_array(jsonb_build_object('name','A','ratioBps',7000),jsonb_build_object('name','B','ratioBps',3000))));
    ver:=r->>'versionId';
    perform public.r82_staff_production(own,jsonb_build_object('operation','publishRecipeVersion','idempotencyKey',k||'-publish','versionId',ver));
    req:=jsonb_build_object('operation','blend','idempotencyKey',k||'-blend','recipeVersionId',ver,'title','QA blend','targetInputGrams',501,'lots',jsonb_build_array(jsonb_build_object('roastedLotId',lot1),jsonb_build_object('roastedLotId',lot2,'unitCostPerGramMinor',2)));
    r:=public.r82_staff_production(own,req); blend:=r->>'outputLotId';
    if (select unit_cost_minor from public.production_inputs where production_run_id=r->>'runId' and roasted_lot_id=lot1)<>3 then raise exception 'QA actual roast cost lineage';end if;
    if (select on_hand_grams from public.roasted_lots where id=lot1)<>329 or (select on_hand_grams from public.roasted_lots where id=lot2)<>350 or (select on_hand_grams from public.roasted_lots where id=blend)<>501 then raise exception 'QA 70/30 ratio';end if;
    perform public.r82_staff_production(own,jsonb_build_object('operation','cupRoast','idempotencyKey',k||'-cup2','roastedLotId',blend,'templateVersionId',tv,'decision','released','confirm',true,'scores',jsonb_build_array(jsonb_build_object('attributeKey','flavor','score',8))));
    insert into public.skus(id,studio_id,owner_id,product_id,code,name,net_weight_grams) values(sku,own,u,prod,'QA','QA',100);
    insert into public.packaging_boms(id,studio_id,owner_id,recipe_version_id,sku_id,net_weight_grams,allowed_loss_bps) values(bom,own,u,ver,sku,100,500);
    insert into public.packaging_materials(id,studio_id,owner_id,code,name,unit,on_hand_qty,unit_cost_minor,currency_code,is_demo) values(mat,own,u,'QA','QA','pcs',3,1,'CNY',false);
    insert into public.packaging_bom_lines(id,studio_id,packaging_bom_id,line_no,material_code,material_name,quantity_per_bag,unit) values(gen_random_uuid()::text,own,bom,1,'QA','QA',1,'pcs');
    req:=jsonb_build_object('operation','package','idempotencyKey',k||'-pack','packagingBomId',bom,'title','QA pack','targetBags',4,'goodBags',4,'lossGrams',0,'roastedLotId',blend);
    begin perform public.r82_staff_production(own,req); raise exception 'QA expected material stock rejection' using errcode='P7778';
      exception when raise_exception then if sqlerrm not like '%INSUFFICIENT_STOCK%' then raise;end if;end;
    if (select on_hand_grams from public.roasted_lots where id=blend)<>501 then raise exception 'QA package rollback';end if;
    req:=jsonb_set(jsonb_set(req,'{targetBags}','3'),'{goodBags}','3');
    r:=public.r82_staff_production(own,req);d:=r->>'outputLotId';
    r:=public.r82_staff_production(own,req);
    if r->>'outputLotId' is distinct from d or (select on_hand_grams from public.roasted_lots where id=blend)<>201 or (select on_hand_qty from public.packaging_materials where id=mat)<>0 then raise exception 'QA package replay';end if;
    perform public.r82_staff_production(own,jsonb_build_object('operation','releaseFinished','idempotencyKey',k||'-fg','finishedLotId',d,'confirm',true));
    if (select released_bags from public.finished_lots where id=d)<>3 then raise exception 'QA finished release';end if;
    -- Staging only. Use the three bags just produced, never fabricate a finished balance.
    declare
      shop text := 'qa-'||gen_random_uuid()::text;
      buyer text := gen_random_uuid()::text;
      addr text := gen_random_uuid()::text;
      ticket text;
      payload jsonb;
      response jsonb;
    begin
      insert into public.mp_storefronts(id,studio_id,owner_id,slug) values(shop,own,u,shop);
      insert into public.mp_official_menu_skus(mp_sku_id,mp_product_id,product_name,sku_name,net_weight_grams,unit_label,price_minor,active)
        values(shop,shop,'QA only','100g',100,'袋',100,true);
      insert into public.mp_catalog_skus(id,storefront_id,mp_sku_id,product_id,internal_sku_id,product_name_snapshot,sku_name_snapshot,net_weight_grams,unit_label,price_minor,enabled)
        values(shop,shop,shop,prod,sku,'QA only','100g',100,'袋',100,true);
      insert into public.mp_customer_accounts(id,studio_id,owner_id,storefront_id,wx_openid) values(buyer,own,u,shop,buyer);
      insert into public.mp_customer_addresses(id,account_id,name,phone,province,city,district,detail,is_default)
        values(addr,buyer,'QA','13000000000','QA','QA','QA','QA only',true);
      if not exists(select 1 from public.mp_read_public_catalog(shop) where in_stock and sku_id=shop)
        then raise exception 'QA release not visible'; end if;
      payload:=jsonb_build_object('studioId',own,'ownerId',u,'storefrontId',shop,'accountId',buyer,'addressId',addr,
        'expectedTotalMinor',300,'idempotencyKey',shop,'requestHash',repeat('a',64),
        'lines',jsonb_build_array(jsonb_build_object('mpSkuId',shop,'quantity',3)));
      response:=public.mp_create_retail_order(payload);
      ticket:=response->>'orderId';
      if ticket is null or response->>'paymentStatus' is distinct from 'offline_pending'
        or public.mp_create_retail_order(payload)->>'orderId' is distinct from ticket
        or not exists(select 1 from public.finished_lots where id=d and reserved_bags=3 and on_hand_bags=3)
        or not exists(select 1 from public.mp_read_public_catalog(shop) where not in_stock)
        then raise exception 'QA reserve/replay'; end if;
      begin
        perform public.mp_create_retail_order(payload||jsonb_build_object('idempotencyKey',shop||'-second','requestHash',repeat('b',64)));
        raise exception 'QA oversold' using errcode='P7778';
      exception when sqlstate 'P0001' then
        if sqlerrm <> 'INSUFFICIENT_STOCK' then raise; end if;
      end;
      perform public.mp_cancel_retail_order(own,u,buyer,ticket,shop||'-cancel',repeat('c',64));
      response:=public.mp_cancel_retail_order(own,u,buyer,ticket,shop||'-cancel',repeat('c',64));
      if response->>'idempotent' is distinct from 'true'
        or not exists(select 1 from public.finished_lots where id=d and reserved_bags=0 and on_hand_bags=3 and released_bags=3)
        or not exists(select 1 from public.mp_read_public_catalog(shop) where in_stock)
        then raise exception 'QA cancellation did not restore availability'; end if;
      response:=public.mp_create_retail_order(payload||jsonb_build_object('idempotencyKey',shop||'-retry','requestHash',repeat('d',64)));
      ticket:=response->>'orderId';
      perform public.mp_confirm_merchant_order(own,u,ticket);
      payload:=jsonb_build_object('studioId',own,'orderId',ticket,'carrierName','QA only','trackingNumber',shop,
        'idempotencyKey',shop||'-ship','requestHash',repeat('e',64));
      response:=public.mp_ship_merchant_order(u,payload);
      if response->>'paymentStatus' is distinct from 'offline_pending'
        or public.mp_ship_merchant_order(u,payload)->>'shipmentId' is distinct from response->>'shipmentId'
        then raise exception 'QA shipping replay'; end if;
      if not exists(select 1 from public.finished_lots where id=d and reserved_bags=0 and on_hand_bags=0 and released_bags=0)
        or (select count(*) from public.finished_lot_movements where finished_lot_id=d and direction='out' and movement_type='shipment')<>1
        or not exists(select 1 from public.finished_lot_movements where finished_lot_id=d and reference_id=response->>'shipmentId'
                      and quantity_bags=3 and balance_after_on_hand=0 and balance_after_reserved=0)
        or not exists(select 1 from public.mp_read_public_catalog(shop) where not in_stock)
        then raise exception 'QA shipping ledger'; end if;
    end;
    begin
      perform public.r82_issue_roast_batch(foreign_studio,jsonb_build_object('batchId',b,'idempotencyKey',k,'expectedLines',plan));
      raise exception 'QA expected tenant rejection' using errcode='P7778';
    exception when insufficient_privilege then null; when no_data_found then null; end;
    begin
      perform public.r82_staff_production(foreign_studio,jsonb_build_object('operation','startRoast','idempotencyKey',k||'-foreign','batchId',b));
      raise exception 'QA expected production tenant rejection' using errcode='P7778';
    exception when insufficient_privilege then null;when no_data_found then null;end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'session_id',vsess,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',viewer::text,true);
    begin
      perform public.r82_create_goods_receipt(own,req);
      raise exception 'QA expected viewer rejection' using errcode='P7778';
    exception when insufficient_privilege then null; end;
    begin
      perform public.r82_staff_production(own,jsonb_build_object('operation','releaseFinished','idempotencyKey',k||'-viewer','finishedLotId',d,'confirm',true));
      raise exception 'QA expected viewer production rejection' using errcode='P7778';
    exception when insufficient_privilege then null;end;
    raise exception 'ROLLBACK_QA_SUCCESS' using errcode='P7777';
  exception when sqlstate 'P7777' then
    -- All inserted fixtures, ledger rows, auth claims and modifications are rolled back.
    null;
  end;
end
$qa$;
select 'PASS: new bean/recipe master replay, receipt, issue, create/cancel roast, green release, return, roast finish, conflict replay, cupping, 70/30 blend, receipt-to-issue cost lineage, packaging rollback/replay, finished release, storefront reservation, replay, insufficient stock, cancel and restore, shipment replay and ledger, tenant/viewer guards and legacy RPC denial; all fixture changes rolled back' as result;
