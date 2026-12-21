begin;
do $$
declare
  u uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid(); a uuid:=gen_random_uuid();
  k text:=a::text; email text:=staff::text||'@example.invalid'; token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  period date:=date_trunc('month',statement_timestamp() at time zone 'Asia/Shanghai')::date;
  payload jsonb; receipt jsonb; sale text; item text; reserve jsonb; shipment jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at) values (u,u::text||'@example.invalid',now()),(staff,email,now());
  insert into auth.sessions(id,user_id) values(u,u),(staff,staff);
  insert into public.studios(id,name,created_by,data_owner_id) values(a,'Counter QA',u,u);
  insert into public.studio_members(studio_id,user_id,role) values(a,u,'owner');
  insert into private.studio_access_grants(studio_id,source,plan,ends_at) values(a,'subscription','professional',now()+interval '1 day');
  insert into public.customers(id,studio_id,owner_id,code,name) values(k,a,u,'QA','Sales QA');
  insert into public.products(id,studio_id,owner_id,code,name) values(k,a,u,'QA','Sales QA');
  insert into public.skus(id,studio_id,owner_id,product_id,code,name,net_weight_grams,unit_label) values(k,a,u,k,'QA','Sales QA',227,'袋');
  insert into public.mp_storefronts(id,studio_id,owner_id,slug,status) values(k,a,u,k,'closed');
  insert into public.mp_official_menu_skus(mp_sku_id,mp_product_id,product_name,sku_name,net_weight_grams,unit_label,price_minor)
    values(k,k,'QA','QA',227,'袋',4580);
  insert into public.mp_catalog_skus(id,storefront_id,mp_sku_id,product_id,internal_sku_id,product_name_snapshot,sku_name_snapshot,net_weight_grams,unit_label,price_minor,enabled)
    values(k,k,k,k,k,'QA','QA',227,'袋',4580,true);
  insert into public.finished_lots(id,owner_id,studio_id,sku_id,lot_code,quality_status,on_hand_bags,released_bags,is_demo)
    values(k,u,a,k,'TEST','released',1,1,false);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',u)::text,true);
  set local role authenticated;
  perform public.create_studio_invite_v3(a,email,'sales',token);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',staff,'session_id',staff)::text,true);
  perform public.accept_studio_invite(token);
  if exists(select from public.finished_lots where studio_id=a) or exists(select from public.customers where studio_id=a)
    then raise exception 'private details visible'; end if;
  if jsonb_array_length(public.counter_snapshot_v12(a)->'lots')<>1 then raise exception 'missing balance'; end if;
  begin
    perform public.counter_snapshot_v12(gen_random_uuid());
    raise exception 'foreign counter visible';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.roast_batches(id,studio_id,owner_id,batch_code,status) values(k,a,u,'test','planned');
    raise exception 'sales wrote production';
  exception when insufficient_privilege then null; end;
  payload:=jsonb_build_object('idempotencyKey',k,'customerId',k,'items',jsonb_build_array(jsonb_build_object('skuId',k,'quantityBags',1,'unitPriceMinor',4580)));
  begin
    perform public.r82_create_order_draft(a,jsonb_set(payload,'{items,0,unitPriceMinor}','1'));
    raise exception 'price tamper';
  exception when insufficient_privilege then null; end;
  receipt:=public.r82_create_order_draft(a,payload);
  if receipt<>public.r82_create_order_draft(a,payload) then raise exception 'duplicate'; end if;
  sale:=receipt#>>'{order,id}';
  select id into item from public.order_items where order_id=sale;
  perform public.r82_counter_confirm(a,jsonb_build_object('orderId',sale));
  payload:=jsonb_build_object('orderId',sale,'orderItemId',item,'quantityBags',1,'finishedLotId',k,'idempotencyKey','reserve-'||k);
  reserve:=public.r82_counter_reserve(a,payload);
  if reserve<>public.r82_counter_reserve(a,payload) then raise exception 'reservation retry'; end if;
  payload:=jsonb_build_object('orderId',sale,'lines',jsonb_build_array(payload||reserve),'idempotencyKey','ship-'||k);
  shipment:=public.r82_counter_ship(a,payload);
  if shipment<>public.r82_counter_ship(a,payload) or shipment->>'orderStatus'<>'completed' then raise exception 'shipment replay'; end if;
  if not public.counter_snapshot_v12(a) @> '{"lots":[],"today":{"orders":1,"bags":1,"salesMinor":4580}}' then raise exception 'inventory or total mismatch'; end if;
  begin
    perform public.shipment_margin_v12(a,period);
    raise exception 'sales accessed margin';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',u)::text,true);
  if not public.shipment_margin_v12(a,period) @> '{"bags":1,"amount":"4580","cost":null,"margin":null,"incomplete":1}'
    then raise exception 'missing cost counted as profit'; end if;
  begin
    perform public.shipment_margin_v12(gen_random_uuid(),period);
    raise exception 'foreign margin visible';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.finished_lots set unit_cost_per_bag_minor=2100 where studio_id=a and id=k;
  set local role authenticated;
  if not public.shipment_margin_v12(a,period) @> '{"bags":1,"amount":"4580","cost":"2100","margin":"2480"}'
    then raise exception 'unexpected gross margin'; end if;
  if not public.shipment_margin_v12(a,(period - interval '1 month')::date) @> '{"bags":0,"amount":"0","rows":[]}'
    then raise exception 'month boundary failure'; end if;
  reset role;
  update private.studio_access_grants set revoked_at=now() where studio_id=a;
  set local role authenticated;
  begin
    perform public.shipment_margin_v12(a,period);
    raise exception 'expired grant accessed margin';
  exception when insufficient_privilege then null; end;
  reset role;
  update private.studio_access_grants set revoked_at=null where studio_id=a;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',staff,'session_id',staff)::text,true);
  update public.studio_members set status='removed' where studio_id=a and user_id=staff;
  set local role authenticated;
  begin
    perform public.r82_counter_ship(a,payload);
    raise exception 'revoked operator still has access';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
