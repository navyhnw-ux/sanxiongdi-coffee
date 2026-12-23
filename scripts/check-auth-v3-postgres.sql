-- Use psql as the operator of a disposable database with the complete RC schema.
-- Fixtures and changes are rolled back at the end.
\set ON_ERROR_STOP on
begin;

create function pg_temp.expect_error(p_sql text, p_state text, p_message text default null) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_state and (p_message is null or position(p_message in sqlerrm) > 0) then return; end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE %, statement was accepted: %', p_state, p_sql;
end;
$$;
create function pg_temp.require(p_ok boolean, p_description text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'Assertion failed: %', p_description; end if;
end;
$$;
create function pg_temp.actor(p_id uuid, p_session boolean default true) returns void
language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', p_id, 'session_id', case when p_session then p_id end)::text, true)::text;
$$;
insert into auth.users(id,email,email_confirmed_at) values
  ('e3000000-0000-4000-8000-000000000001','v3-owner-a@example.test',now()),
  ('e3000000-0000-4000-8000-000000000002','v3-owner-b@example.test',now()),
  ('e3000000-0000-4000-8000-000000000003','v3-admin@example.test',now()),
  ('e3000000-0000-4000-8000-000000000004','v3-staff@example.test',now()),
  ('e3000000-0000-4000-8000-000000000005','v3-unverified@example.test',null),
  ('e3000000-0000-4000-8000-000000000006','v3-manager@example.test',now());
insert into auth.sessions(id,user_id) select id,id from auth.users where id::text like 'e3000000-%';
insert into private.platform_administrators(user_id) values ('e3000000-0000-4000-8000-000000000003');

set local role anon;
select pg_temp.expect_error($q$select public.studio_applications_v3()$q$, '42501');
set local role authenticated;
select pg_temp.actor('e3000000-0000-4000-8000-000000000005');
select pg_temp.expect_error($q$select public.studio_applications_v3()$q$, '42501');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001', false);
select pg_temp.expect_error($q$select public.studio_applications_v3()$q$, '42501');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require((select count(*)=0 from public.studios), 'verified user starts without a workspace');
select pg_temp.expect_error($q$select public.create_studio_v2('Bypass', gen_random_uuid())$q$, '42501');
select pg_temp.expect_error($q$insert into public.studios(name,created_by) values ('Bypass',auth.uid())$q$, '42501');
select pg_temp.require(public.studio_application_submit_v3('Studio A','first draft',
  'e3100000-0000-4000-8000-000000000001')->>'status' = 'pending', 'submit creates pending application');
select pg_temp.require(public.studio_application_supplement_v3('e3100000-0000-4000-8000-000000000001',
  'supplement')->>'details' = 'supplement', 'own pending supplement is available');
select pg_temp.require(public.studio_application_submit_v3('Studio A','first draft',
  'e3100000-0000-4000-8000-000000000001')->>'details' = 'supplement', 'original request can replay after supplement');
select pg_temp.expect_error($q$select public.studio_application_submit_v3('Another','',gen_random_uuid())$q$, '23505', 'APPLICATION_PENDING');
select pg_temp.expect_error($q$select public.platform_review_studio_v3('e3100000-0000-4000-8000-000000000001','approve')$q$, '42501');
select pg_temp.expect_error($q$insert into public.products(id,owner_id,code,name,studio_id)
  values('v3-pending',auth.uid(),'pending','Pending','e3100000-0000-4000-8000-000000000001')$q$, '42501');
select pg_temp.actor('e3000000-0000-4000-8000-000000000002');
select pg_temp.require(public.studio_applications_v3() = '[]'::jsonb, 'other application is private');
select pg_temp.expect_error($q$select public.studio_application_supplement_v3('e3100000-0000-4000-8000-000000000001','forged')$q$, 'P0002');
select public.studio_application_submit_v3('Studio B','', 'e3100000-0000-4000-8000-000000000002')->>'status';

select pg_temp.actor('e3000000-0000-4000-8000-000000000003');
select pg_temp.require(jsonb_array_length(public.platform_studio_applications_v3()) = 2, 'review queue sees both applications');
select pg_temp.require(public.platform_review_studio_v3('e3100000-0000-4000-8000-000000000001','reject','Need details')->>'status'
  = 'rejected', 'reject records decision');
select public.platform_review_studio_v3('e3100000-0000-4000-8000-000000000002','approve')->>'studioId' as studio_b \gset
select pg_temp.require(public.platform_review_studio_v3('e3100000-0000-4000-8000-000000000002','approve')->>'studioId' = :'studio_b',
  'repeated approval returns the original workspace');

select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require(public.studio_applications_v3()->0->>'reason' = 'Need details', 'applicant can read rejection reason');
select public.studio_application_submit_v3('Studio A','resubmitted', 'e3100000-0000-4000-8000-000000000003')->>'status';
select pg_temp.actor('e3000000-0000-4000-8000-000000000003');
select public.platform_review_studio_v3('e3100000-0000-4000-8000-000000000003','approve')->>'studioId' as studio_a \gset
select pg_temp.require((select count(*)=0 from public.studios), 'platform admin has no business membership');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require((select count(*)=1 from public.studios where id=:'studio_a'), 'activated owner sees only own workspace');
select pg_temp.require((select count(*)=1 from public.locations where studio_id=:'studio_a' and is_default), 'approval creates default warehouse');
select pg_temp.require(public.studio_membership_v1(:'studio_a')->>'plan' = 'free', 'approval has Free plan');
insert into public.products(id,owner_id,studio_id,code,name) values ('v3-a',auth.uid(),:'studio_a','A','Product A');
select pg_temp.actor('e3000000-0000-4000-8000-000000000002');
insert into public.products(id,owner_id,studio_id,code,name) values ('v3-b',auth.uid(),:'studio_b','B','Product B');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require((select count(*)=0 from public.products where id='v3-b'), 'cross-workspace product read denied');
with erased as (delete from public.products where id='v3-b' returning id)
select pg_temp.require((select count(*)=0 from erased), 'cross-workspace product deletion denied');
select pg_temp.expect_error(format($q$insert into public.products(id,owner_id,studio_id,code,name)
  values('v3-foreign',auth.uid(),%L,'X','Foreign')$q$, :'studio_b'), '42501');
select pg_temp.expect_error(format($q$insert into public.skus(id,owner_id,studio_id,product_id,code,name,net_weight_grams)
  values('v3-cross-sku',auth.uid(),%L,'v3-b','X','Foreign',200)$q$, :'studio_a'), '23514', 'STUDIO_SCOPE_MISMATCH');
select pg_temp.expect_error(format($q$update public.products set studio_id=%L where id='v3-a'$q$, :'studio_b'), '23514', 'STUDIO_SCOPE_IMMUTABLE');
select pg_temp.expect_error(format($q$update public.studio_members set status='suspended' where studio_id=%L and role='owner'$q$,
  :'studio_a'), '23514', 'LAST_OWNER');

select pg_temp.require(public.create_studio_invite_v3(:'studio_a','v3-staff@example.test','roaster',repeat('a',64))->>'studio_id'
  = :'studio_a','invite inherits studio');
select pg_temp.require(public.create_studio_invite_v3(:'studio_a','v3-manager@example.test','manager',repeat('b',64))->>'role'
  = 'manager','owner can invite manager');
select pg_temp.actor('e3000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($q$select public.accept_studio_invite(repeat('a',64))$q$, '42501', 'EMAIL_MISMATCH');
select pg_temp.actor('e3000000-0000-4000-8000-000000000004');
select pg_temp.expect_error($q$select public.accept_studio_invite(repeat('a',64))$q$, '23514', 'MEMBER_LIMIT');
select pg_temp.actor('e3000000-0000-4000-8000-000000000003');
select public.platform_membership_v1('grant',jsonb_build_object(
  'studioId', :'studio_a', 'source', 'subscription', 'plan', 'lite', 'endsAt', now()+interval '30 days'));
select pg_temp.actor('e3000000-0000-4000-8000-000000000004');
select pg_temp.expect_error($q$select public.accept_studio_invite(repeat('a',64))$q$, '23514', 'MEMBER_LIMIT');
select pg_temp.actor('e3000000-0000-4000-8000-000000000003');
select public.platform_membership_v1('grant',jsonb_build_object(
  'studioId', :'studio_a', 'source', 'subscription', 'plan', 'professional', 'endsAt', now()+interval '30 days'));
select pg_temp.actor('e3000000-0000-4000-8000-000000000004');
select pg_temp.require(public.accept_studio_invite(repeat('a',64))->>'role' = 'roaster','invite acceptance uses authorized role');
select pg_temp.require(public.accept_studio_invite(repeat('a',64))->>'studioId' = :'studio_a','acceptance safely replays');
select pg_temp.actor('e3000000-0000-4000-8000-000000000006');
select pg_temp.require(public.accept_studio_invite(repeat('b',64))->>'role' = 'manager','manager invitation works');
select pg_temp.expect_error(format($q$update public.studio_members set role='roaster'
  where studio_id=%L and user_id=auth.uid()$q$, :'studio_a'), '42501', 'FORBIDDEN');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
update public.studio_members set status='removed'
where studio_id=:'studio_a' and user_id='e3000000-0000-4000-8000-000000000004';
select pg_temp.actor('e3000000-0000-4000-8000-000000000004');
select pg_temp.require((select count(*)=0 from public.products), 'issued session loses access after roster removal');

select pg_temp.actor('e3000000-0000-4000-8000-000000000003');
select public.platform_studio_state_v3(:'studio_a','suspend');
select pg_temp.require((select count(*)=0 from public.products), 'platform manager cannot see business records');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require((select count(*)=0 from public.products), 'suspension takes effect before next read');
select pg_temp.expect_error(format($q$select public.manage_studio_v2(%L,'archive')$q$, :'studio_a'), '42501');
select pg_temp.actor('e3000000-0000-4000-8000-000000000003');
select public.platform_studio_state_v3(:'studio_a','resume');
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require((select count(*)=1 from public.products), 'resuming restores own products only');
reset role;
update private.studio_access_grants set ends_at=now()-interval '1 day'
  where studio_id=:'studio_a' and source='subscription';
set local role authenticated;
select pg_temp.actor('e3000000-0000-4000-8000-000000000001');
select pg_temp.require(public.studio_membership_v1(:'studio_a') @> '{"plan":"free","status":"expired","capabilities":{"coreWrite":true,"counter":false,"storefront":false}}', 'expired membership falls back to Free');
select pg_temp.require((select count(*)=1 from public.products), 'expiry preserves business records');
reset role;
rollback;
\echo PASS Authentication V3 real PostgreSQL approval, invitations, tenant constraints and lifecycle
