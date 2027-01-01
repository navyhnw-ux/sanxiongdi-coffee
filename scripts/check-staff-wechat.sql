-- Only run with psql against an EMPTY throwaway local database.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema private;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, banned_until timestamptz, deleted_at timestamptz);
create table auth.sessions(id uuid primary key, user_id uuid, created_at timestamptz, not_after timestamptz);
\ir ../supabase/migrations/20270101120000_staff_wechat_identity.sql
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); t uuid := gen_random_uuid();
  app text := 'wx0123456789abcdef'; subject text := repeat('a',64);
  fn regprocedure := 'public.mp_staff_wechat_link(text,text,text,uuid,uuid)';
begin
  if has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
    or not has_function_privilege('service_role',fn,'execute')
    or has_table_privilege('authenticated','private.staff_wechat_links','select') then raise exception 'privilege leak'; end if;
  insert into auth.users(id,email,email_confirmed_at,banned_until,deleted_at) values (a,a::text||'@example.invalid',now(),null,null),(b,b::text||'@example.invalid',null,null,null);
  insert into auth.sessions(id,user_id,created_at,not_after) values (s,a,now(),null),(t,b,now(),null);
  set local role service_role;
  assert public.mp_staff_wechat_link('bind',app,subject,b,t)->>'error'='INVALID_SESSION';
  assert public.mp_staff_wechat_link('bind',app,subject,a,t)->>'error'='INVALID_SESSION';
  assert public.mp_staff_wechat_link('bind',app,subject,a,s)='{"linked":true}';
  assert public.mp_staff_wechat_link('bind',app,subject,a,s)='{"linked":true}';
  assert public.mp_staff_wechat_link('resolve',app,subject,null,null)->>'id'=a::text;
  assert public.mp_staff_wechat_link('resolve','wxfedcba9876543210',subject,null,null)='{"linked":false}';
  assert public.mp_staff_wechat_link('bind',app,repeat('b',64),a,s)->>'error'='LINK_CONFLICT';
  reset role;
  update auth.users set email_confirmed_at=now() where id=b;
  assert public.mp_staff_wechat_link('bind',app,subject,b,t)->>'error'='LINK_CONFLICT';
  update auth.users set banned_until=now()+interval '1 day' where id=a;
  assert public.mp_staff_wechat_link('resolve',app,subject,null,null)='{"linked":false}';
  update auth.users set banned_until=null where id=a;
  update auth.sessions set created_at=now()-interval '1 hour' where id=s;
  assert public.mp_staff_wechat_link('unbind',app,null,a,s)->>'error'='REAUTH_REQUIRED';
  update auth.sessions set created_at=now() where id=s;
  assert public.mp_staff_wechat_link('unbind',app,null,a,s)='{"linked":false}';
  assert public.mp_staff_wechat_link('resolve',app,subject,null,null)='{"linked":false}';
  delete from auth.sessions where id in (s,t);
  assert public.mp_staff_wechat_link('bind',app,subject,a,s)->>'error'='INVALID_SESSION';
end
$test$;
rollback;
