-- Run on an isolated RC database with ON_ERROR_STOP. Everything rolls back.
begin;
do $$
declare
  u uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid(); a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); own uuid:=gen_random_uuid(); temp_id uuid;
begin
  insert into auth.users(id,email,email_confirmed_at) values (u,u::text||'@example.invalid',now()),
    (other_user,other_user::text||'@example.invalid',now());
  insert into auth.sessions(id,user_id) values(u,u),(other_user,other_user);
  insert into public.studios(id,name,created_by,data_owner_id) values (a,'Quota A',u,u),(b,'Quota B',other_user,other_user);
  insert into public.studio_members(studio_id,user_id,role) values (a,u,'owner'),(b,other_user,'owner');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',u)::text,true);
  set local role authenticated;
  begin
    perform public.studio_membership_v1(b);
    raise exception 'other quota visible';
  exception when insufficient_privilege then null; end;
  begin
    perform public.studio_application_submit_v3('Extra','',gen_random_uuid());
    raise exception 'free extra workspace';
  exception when check_violation then if sqlerrm <> 'WORKSPACE_LIMIT' then raise; end if; end;
  insert into public.green_bean_profiles(id,owner_id,studio_id,name,origin_country)
    select own::text||i,u,a,'sample'||i,'CN' from generate_series(1,10) i;
  insert into public.roast_batches(id,owner_id,studio_id,batch_code,status,created_at)
    select own::text||i,u,a,'R'||i,'planned','2001-01-01' from generate_series(1,10) i;
  insert into public.roast_batches(id,owner_id,studio_id,batch_code,status)
    values (own::text||1,u,a,'R1','planned') on conflict(id) do update set status='planned';
  delete from public.roast_batches where id=own::text||1;
  begin
    insert into public.roast_batches(id,owner_id,studio_id,batch_code,status) values(own::text,u,a,'R11','planned');
    raise exception 'monthly limit not enforced';
  exception when insufficient_privilege then if sqlerrm <> 'ENTITLEMENT_REQUIRED:roast_batches' then raise; end if; end;
  begin
    insert into public.green_bean_profiles(id,owner_id,studio_id,name,origin_country) values(own::text,u,a,'Eleven','CN');
    raise exception 'profile limit not enforced';
  exception when insufficient_privilege then if sqlerrm <> 'ENTITLEMENT_REQUIRED:green_bean_profiles' then raise; end if; end;
  begin
    insert into public.customers(id,owner_id,studio_id,code,name) values(own::text,u,a,'C','Test');
    raise exception 'free CRM write';
  exception when insufficient_privilege then if sqlerrm <> 'ENTITLEMENT_REQUIRED:customers' then raise; end if; end;
  if not (public.studio_membership_v1(a)->'usage' @> '{"monthlyRoasts":10,"greenBeans":10,"members":1,"workspaces":{"limit":1,"owned":1}}') then
    raise exception 'unexpected usage %',public.studio_membership_v1(a);
  end if;
  reset role;
  insert into private.studio_access_grants(studio_id,source,plan,ends_at) values(a,'subscription','business',now()+interval '1 day');
  for i in 1..3 loop
    temp_id:=gen_random_uuid();
    begin
      insert into public.studios(id,name,created_by,data_owner_id) values(temp_id,'Business',u,u);
      insert into public.studio_members(studio_id,user_id,role) values(temp_id,u,'owner');
      if i=3 then raise exception 'fourth workspace'; end if;
    exception when check_violation then if i<>3 or sqlerrm<>'WORKSPACE_LIMIT' then raise; end if; end;
  end loop;
  insert into public.green_bean_profiles(id,owner_id,studio_id,name,origin_country) values(own::text,u,a,'Eleven','CN');
  update private.studio_access_grants set ends_at=now()-interval '1 second' where studio_id=a;
  set local role authenticated;
  if not (public.studio_membership_v1(a) @> '{"plan":"free","status":"expired","usage":{"greenBeans":11,"workspaces":{"limit":1,"owned":3}},"capabilities":{"historyRead":true,"basicExport":true}}')
    or (select count(*) from public.green_bean_profiles where studio_id=a)<>11 then raise exception 'expiry data loss'; end if;
  begin
    insert into public.green_bean_profiles(id,owner_id,studio_id,name,origin_country) values(gen_random_uuid()::text,u,a,'Excess','CN');
    raise exception 'downgrade bypass';
  exception when insufficient_privilege then if sqlerrm <> 'ENTITLEMENT_REQUIRED:green_bean_profiles' then raise; end if; end;
  reset role;
end $$;
rollback;
