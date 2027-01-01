-- Staging only; no emails sent, every synthetic auth and business row rolls back.
do $qa$
declare
  owner_id uuid:=gen_random_uuid(); staff_id uuid:=gen_random_uuid(); new_id uuid:=gen_random_uuid();
  owner_session uuid:=gen_random_uuid(); staff_session uuid:=gen_random_uuid(); new_session uuid:=gen_random_uuid();
  v_studio_id uuid:=gen_random_uuid(); app_id uuid:=gen_random_uuid();
  owner_email text:='qa-'||owner_id::text||'@example.invalid';
  staff_email text:='qa-'||staff_id::text||'@example.invalid';
  new_email text:='qa-'||new_id::text||'@example.invalid';
  token_hash text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'); r jsonb;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,role,aud)
      values(owner_id,owner_email,now(),now(),now(),'authenticated','authenticated'),
      (staff_id,staff_email,now(),now(),now(),'authenticated','authenticated'),
      (new_id,new_email,now(),now(),now(),'authenticated','authenticated');
    insert into auth.sessions(id,user_id,created_at,updated_at)
      values(owner_session,owner_id,now(),now()),(staff_session,staff_id,now(),now()),(new_session,new_id,now(),now());
    insert into public.studios(id,name,created_by,data_owner_id) values(v_studio_id,'ROLLBACK IDENTITY QA',owner_id,owner_id);
    insert into public.studio_members(studio_id,user_id,role,status) values(v_studio_id,owner_id,'owner','active') on conflict do nothing;
    insert into private.studio_trials(studio_id,starts_at,ends_at) values(v_studio_id,now(),now()+interval '1 day') on conflict do nothing;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id',owner_session,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    r:=public.create_studio_invite_v3(v_studio_id,staff_email,'manager',token_hash);
    if r->>'role' is distinct from 'manager' then raise exception 'QA role mismatch'; end if;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',new_id,'session_id',new_session,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',new_id::text,true);
    begin
      perform public.accept_studio_invite(token_hash);
      raise exception 'QA expected email mismatch' using errcode='P7778';
    exception when insufficient_privilege then if sqlerrm not like '%EMAIL_MISMATCH%' then raise; end if; end;
    r:=public.studio_application_submit_v3('ROLLBACK APPLICATION QA','Synthetic fixture',app_id);
    if r->>'status' is distinct from 'pending' or (select count(*) from public.studio_members m where m.user_id=new_id)<>0 then
      raise exception 'QA application must not grant membership';
    end if;
    r:=public.studio_applications_v3();
    if r->0->>'id' is distinct from app_id::text then raise exception 'QA application listing'; end if;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',staff_id,'session_id',staff_session,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',staff_id::text,true);
    r:=public.accept_studio_invite(token_hash);
    if r->>'studioId' is distinct from v_studio_id::text or r->>'role' is distinct from 'manager' then raise exception 'QA acceptance incorrect'; end if;
    if not private.has_studio_role(v_studio_id,array['manager']) or not private.studio_has_capability(v_studio_id,'coreWrite') then raise exception 'QA manager cannot use core ledger'; end if;
    r:=public.accept_studio_invite(token_hash);
    if r->>'role' is distinct from 'manager' then raise exception 'QA invitation replay'; end if;
    raise exception 'ROLLBACK_QA_SUCCESS' using errcode='P7777';
  exception when sqlstate 'P7777' then null;
  end;
end
$qa$;
select 'PASS: wrong email rejected, independent signup application remains pending, correct invited email receives manager membership/core write, accept replay safe; all fixture changes rolled back' as result;
