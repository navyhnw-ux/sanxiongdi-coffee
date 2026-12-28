-- Master data creation remains tenant-scoped, with request-level idempotency.
create or replace function private.staff_setup_v1(p_studio_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  p jsonb:=p_payload-'ownerId'; a text:=p->>'operation'; k text:=p->>'idempotencyKey';
  own uuid; cached jsonb; result jsonb; idnew text:=gen_random_uuid()::text;
  profile text; supplier text; product text; nm text; suppliercode text; mode text; entitytype text;
begin
  perform private.r82_require_writer(p_studio_id);
  if not private.has_studio_role(p_studio_id,array['owner','manager']) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  if k is null or k !~ '^[A-Za-z0-9._:-]{8,128}$' or length(p::text)>12000 then raise exception 'INVALID_INPUT'; end if;
  select data_owner_id into own from public.studios where id=p_studio_id;
  if own is null then raise exception 'NOT_FOUND'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_studio_id::text||':staff-production:'||k,0));
  cached:=private.r82_idempotent_get(p_studio_id,'staff_production',k);
  if cached is not null then
    if cached->'request' is distinct from p then raise exception 'CONFLICT_IDEMPOTENCY_KEY'; end if;
    return (cached->'result')||jsonb_build_object('idempotent',true);
  end if;
  if a='createGreenLot' then
    profile:=nullif(btrim(p->>'profileId'),''); supplier:=nullif(btrim(p->>'supplierId'),'');
    if profile is null then
      nm:=btrim(p->>'profileName');
      if length(coalesce(nm,'')) not between 1 and 120 or length(coalesce(btrim(p->>'originCountry'),'')) not between 1 and 80 then raise exception 'INVALID_INPUT'; end if;
      profile:=gen_random_uuid()::text;
      insert into public.green_bean_profiles(id,studio_id,owner_id,name,origin_country,region,process_method,variety)
        values(profile,p_studio_id,own,nm,btrim(p->>'originCountry'),left(p->>'region',120),left(p->>'processMethod',120),left(p->>'variety',120))
        on conflict(owner_id,name) do nothing;
      select id into profile from public.green_bean_profiles where studio_id=p_studio_id and owner_id=own and name=nm;
    end if;
    if profile is null or not exists(select 1 from public.green_bean_profiles where id=profile and studio_id=p_studio_id and owner_id=own) then raise exception 'NOT_FOUND'; end if;
    if supplier is null then
      nm:=btrim(p->>'supplierName');
      if length(coalesce(nm,'')) not between 1 and 120 then raise exception 'INVALID_INPUT'; end if;
      supplier:=gen_random_uuid()::text;
      insert into public.suppliers(id,studio_id,owner_id,name) values(supplier,p_studio_id,own,nm) on conflict(owner_id,name) do nothing;
      select id into supplier from public.suppliers where studio_id=p_studio_id and owner_id=own and name=nm;
    end if;
    if supplier is null or not exists(select 1 from public.suppliers where id=supplier and studio_id=p_studio_id and owner_id=own) then raise exception 'NOT_FOUND'; end if;
    suppliercode:=btrim(p->>'lotCode');
    if length(coalesce(suppliercode,'')) not between 1 and 120 then raise exception 'INVALID_INPUT'; end if;
    if exists(select 1 from public.green_bean_lots where owner_id=own and supplier_id=supplier and supplier_lot_code=suppliercode) then raise exception 'CONFLICT'; end if;
    insert into public.green_bean_lots(id,studio_id,owner_id,profile_id,supplier_id,supplier_lot_code,received_date,notes)
      values(idnew,p_studio_id,own,profile,supplier,suppliercode,nullif(p->>'receivedDate','')::date,left(p->>'notes',2000));
    result:=jsonb_build_object('greenBeanLotId',idnew,'status','created');entitytype:='green_bean_lot';
  elsif a='createRecipe' then
    product:=nullif(btrim(p->>'productId'),''); nm:=btrim(p->>'name'); mode:=p->>'mode';
    if length(coalesce(nm,'')) not between 1 and 120 or mode is null or mode not in ('single_origin','pre_roast_blend','post_roast_blend') then raise exception 'INVALID_INPUT'; end if;
    if product is null then
      if length(coalesce(btrim(p->>'productName'),'')) not between 1 and 120 then raise exception 'INVALID_INPUT'; end if;
      product:=gen_random_uuid()::text;
      insert into public.products(id,studio_id,owner_id,code,name,is_demo)
        values(product,p_studio_id,own,'P-'||upper(substr(product,1,12)),btrim(p->>'productName'),false);
    end if;
    if not exists(select 1 from public.products where studio_id=p_studio_id and owner_id=own and id=product and not is_demo) then raise exception 'NOT_FOUND'; end if;
    insert into public.recipes(id,studio_id,owner_id,product_id,code,name,production_mode,is_demo)
      values(idnew,p_studio_id,own,product,'R-'||upper(substr(idnew,1,12)),nm,mode,false);
    result:=jsonb_build_object('recipeId',idnew,'productId',product,'status','created');entitytype:='recipe';
  else raise exception 'INVALID_INPUT'; end if;
  insert into public.audit_logs(id,studio_id,owner_id,action,entity_type,entity_id,details_json)
    values(gen_random_uuid()::text,p_studio_id,own,'staff.'||a,entitytype,idnew,jsonb_build_object('actorId',auth.uid(),'requestKey',k,'result',result));
  result:=result||jsonb_build_object('ok',true,'idempotent',false);
  perform private.r82_idempotent_put(p_studio_id,'staff_production',k,jsonb_build_object('request',p,'result',result));
  return result;
end;
$$;
create or replace function public.r82_staff_production(p_studio_id uuid,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select case when p_payload->>'operation' in ('createGreenLot','createRecipe') then private.staff_setup_v1(p_studio_id,p_payload)
    else private.staff_production_v1(p_studio_id,p_payload) end;
$$;
revoke all on function private.staff_setup_v1(uuid,jsonb),public.r82_staff_production(uuid,jsonb) from public,anon;
grant execute on function private.staff_setup_v1(uuid,jsonb),public.r82_staff_production(uuid,jsonb) to authenticated;
