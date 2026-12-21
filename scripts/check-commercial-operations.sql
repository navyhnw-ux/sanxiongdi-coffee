-- Simulated verifier outputs, real Postgres ACL and subscription transaction.
begin;
do $$
declare
  u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); admin_user uuid:=gen_random_uuid();
  f uuid:=gen_random_uuid(); prod text:='DIRECT_2f4c7563ec333a4bb5e299cf9098af98';
  s timestamptz:=date_trunc('second',statement_timestamp()); e timestamptz:=s+interval '1 month';
begin
  insert into auth.users(id,email,email_confirmed_at) values(u,u::text||'@example.invalid',now()),(admin_user,admin_user::text||'@example.invalid',now());
  insert into auth.sessions(id,user_id) values(u,u),(admin_user,admin_user);
  insert into private.platform_administrators(user_id) values(admin_user);
  insert into public.studios(id,name,created_by,data_owner_id) values(a,'Consult QA',u,u);
  insert into public.studio_members(studio_id,user_id,role) values(a,u,'owner');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',u)::text,true);
  set local role authenticated;
  begin
    perform public.record_nowpay_consult_v12(a,u,prod,'active',s,e);
    raise exception 'client issued grant';
  exception when insufficient_privilege then null; end;
  begin
    perform public.commercial_operations_v12('overview');
    raise exception 'owner read platform';
  exception when insufficient_privilege then null; end;
  perform public.commercial_operations_v12('feedback',a,f,'QA');
  perform public.commercial_operations_v12('feedback',a,f,'QA');
  reset role;
  perform set_config('request.jwt.claims','{}',true);
  set local role service_role;
  if public.record_nowpay_consult_v12(a,u,prod,'active',s-interval '1 day',e) <> 'review' then raise exception 'unbound activation'; end if;
  begin
    perform public.record_nowpay_consult_v12(a,u,prod,'active',s,e-interval '2 months');
    raise exception 'expired grant';
  exception when invalid_parameter_value then null; end;
  if public.record_nowpay_consult_v12(a,u,prod,'purchase_required',null,null)<>'pending' then raise exception 'missing binding'; end if;
  if public.record_nowpay_consult_v12(a,u,prod,'active',s,e)<>'activated' then raise exception 'grant'; end if;
  if public.record_nowpay_consult_v12(a,u,prod,'active',s,e)<>'duplicate' then raise exception 'replay'; end if;
  if public.record_nowpay_consult_v12(a,u,prod,'active',s,e+interval '1 month')<>'renewed' then raise exception 'renew'; end if;
  if public.record_nowpay_consult_v12(a,u,prod,'active',s,e)<>'review' then raise exception 'stale interval'; end if;
  reset role;
  insert into public.studios(id,name,created_by,data_owner_id) values(b,'Second QA',u,u);
  insert into public.studio_members(studio_id,user_id,role) values(b,u,'owner');
  set local role service_role;
  if public.record_nowpay_consult_v12(b,u,prod,'active',s,e)<>'review' then raise exception 'studio reuse'; end if;
  reset role;
  if exists(select from private.studio_access_grants where studio_id=b) then raise exception 'cross grant'; end if;
  if (select ends_at from private.studio_access_grants where studio_id=a and source='subscription') is distinct from e+interval '1 month' then raise exception 'expiry drift'; end if;
  update private.studio_access_grants set revoked_at=now() where studio_id=a;
  set local role service_role;
  if public.record_nowpay_consult_v12(a,u,prod,'active',s,e+interval '2 month')<>'review' then raise exception 'revocation override'; end if;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_user,'session_id',admin_user)::text,true);
  set local role authenticated;
  if not public.commercial_operations_v12('overview')->'feedback' @> jsonb_build_array(jsonb_build_object('id',f)) then raise exception 'missing feedback'; end if;
  perform public.commercial_operations_v12('resolve',null,f);
  perform public.commercial_operations_v12('close_feedback');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',u)::text,true);
  begin
    perform public.commercial_operations_v12('feedback',a,gen_random_uuid(),'blocked');
    raise exception 'feature flag bypass';
  exception when invalid_parameter_value then null; end;
  reset role;
end $$;
rollback;
