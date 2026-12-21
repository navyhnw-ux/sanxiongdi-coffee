-- Isolated PostgreSQL only. The assertions run as authenticated with real RLS.
begin;
do $$
declare
  actor uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
  studio uuid := gen_random_uuid(); other_studio uuid := gen_random_uuid();
  plan_row record; operation record; result jsonb;
  fixture_id text; accepted boolean;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[actor,outsider]) id;
  insert into auth.sessions(id,user_id) values(actor,actor),(outsider,outsider);
  insert into public.studios(id,name,created_by,data_owner_id)
    values(studio,'Matrix',actor,actor),(other_studio,'Foreign',outsider,outsider);
  insert into public.studio_members(studio_id,user_id,role)
    values(studio,actor,'owner'),(other_studio,outsider,'owner');
  insert into public.products(id,studio_id,owner_id,code,name)
    values(studio::text,studio,actor,'M','Matrix');
  insert into public.locations(id,studio_id,owner_id,code,name)
    values(studio::text,studio,actor,'MAIN','Main');
  insert into public.green_bean_profiles(id,studio_id,owner_id,name,origin_country)
    values(other_studio::text,other_studio,outsider,'Foreign','CN');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',actor)::text,true);
  for plan_row in select * from (values
    ('free',1,1,false,false,0), ('lite',1,1,false,false,1),
    ('professional',5,1,true,false,2), ('business',15,3,true,true,3)
  ) as p(plan,seats,workspaces,counter,storefront,rank) loop
    if plan_row.plan <> 'free' then
      insert into private.studio_access_grants(studio_id,source,plan,ends_at)
        values(studio,'subscription',plan_row.plan,now()+interval '1 day')
        on conflict(studio_id,source) do update set plan=excluded.plan;
    end if;
    set local role authenticated;
    result:=public.studio_membership_v1(studio);
    if not result @> jsonb_build_object('plan',plan_row.plan,
      'usage',jsonb_build_object('memberLimit',plan_row.seats,'workspaces',jsonb_build_object('limit',plan_row.workspaces)),
      'capabilities',jsonb_build_object('coreWrite',true,'historyRead',true,'basicExport',true,
        'counter',plan_row.counter,'storefront',plan_row.storefront)) then
      raise exception 'Unexpected membership for %: %',plan_row.plan,result;
    end if;
    if exists(select from public.green_bean_profiles where studio_id=other_studio) then raise exception 'Cross-studio data read'; end if;
    for operation in select * from (values
      ('green_bean_profiles',0,'(id,studio_id,owner_id,name,origin_country) values($1,$2,$3,$1,''CN'')'),
      ('roast_batches',0,'(id,studio_id,owner_id,batch_code,status) values($1,$2,$3,$1,''planned'')'),
      ('recipes',1,'(id,studio_id,owner_id,product_id,code,name,production_mode) values($1,$2,$3,$2::text,$1,$1,''single_origin'')'),
      ('stocktakes',1,'(id,studio_id,owner_id,code) values($1,$2,$3,$1)'),
      ('customers',2,'(id,studio_id,owner_id,code,name) values($1,$2,$3,$1,$1)'),
      ('production_runs',2,'(id,studio_id,owner_id,run_type,code,title,idempotency_key) values($1,$2,$3,''packaging'',$1,$1,$1)'),
      ('locations',3,'(id,studio_id,owner_id,code,name) values($1,$2,$3,$1,$1)')
    ) as m(table_name,min_rank,values_clause) loop
      fixture_id:=gen_random_uuid()::text;
      accepted:=true;
      begin
        execute format('insert into public.%I %s',operation.table_name,operation.values_clause) using fixture_id,studio,actor;
      exception when insufficient_privilege then
        if sqlerrm <> 'ENTITLEMENT_REQUIRED:'||operation.table_name then raise; end if;
        accepted:=false;
      end;
      if accepted <> (plan_row.rank>=operation.min_rank) then
        raise exception 'Unexpected % write for %',operation.table_name,plan_row.plan;
      end if;
    end loop;
    reset role;
  end loop;
  update private.studio_access_grants set ends_at=now()-interval '1 second' where studio_id=studio;
  set local role authenticated;
  if not public.studio_membership_v1(studio) @> '{"plan":"free","status":"expired","capabilities":{"historyRead":true,"basicExport":true,"counter":false,"storefront":false}}'
     or (select count(*) from public.recipes where studio_id=studio)<>3
     or (select count(*) from public.customers where studio_id=studio)<>2
     or (select count(*) from public.roast_batches where studio_id=studio)<>4 then
    raise exception 'Expiry changed historical rows';
  end if;
  reset role;
  raise notice 'PASS all four plans, 28 business write cases, quotas, tenant read isolation and expiry history';
end $$;
rollback;
