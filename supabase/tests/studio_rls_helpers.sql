-- SQL-level checks for private.is_studio_member / has_studio_role / current_user_email
-- Run against Supabase Postgres 17 after migration 20261115_studios_members.sql
-- Usage: psql ... -v ON_ERROR_STOP=1 -f supabase/tests/studio_rls_helpers.sql

do $$
declare
  v_owner uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_viewer uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  v_studio uuid;
  ok boolean;
begin
  delete from public.studio_members where user_id in (v_owner, v_viewer);
  delete from public.studio_invites where invited_by in (v_owner, v_viewer);
  delete from public.studios where created_by in (v_owner, v_viewer);
  delete from public.locations loc where loc.owner_id in (v_owner, v_viewer);
  delete from public.profiles where id in (v_owner, v_viewer);
  delete from auth.users where id in (v_owner, v_viewer);

  insert into auth.users (id, email, encrypted_password, confirmed_at, created_at, updated_at, instance_id, aud, role)
  values
    (v_owner, 'owner-rls@test.local', crypt('x', gen_salt('bf')), now(), now(), now(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
    (v_viewer, 'viewer-rls@test.local', crypt('x', gen_salt('bf')), now(), now(), now(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

  select s.id into v_studio from public.studios s where s.created_by = v_owner limit 1;
  if v_studio is null then
    raise exception 'expected handle_new_user to create studio for owner';
  end if;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (v_studio, v_viewer, 'viewer', 'active')
  on conflict (studio_id, user_id) do update set role = 'viewer', status = 'active';

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  select private.is_studio_member(v_studio) into ok;
  if not ok then raise exception 'owner should be member'; end if;
  select private.has_studio_role(v_studio, array['owner','manager']) into ok;
  if not ok then raise exception 'owner should have mgmt role'; end if;

  perform set_config('request.jwt.claim.sub', v_viewer::text, true);
  select private.is_studio_member(v_studio) into ok;
  if not ok then raise exception 'viewer should be member'; end if;
  select private.has_studio_role(v_studio, array['owner','manager','roaster']) into ok;
  if ok then raise exception 'viewer must not have recipe write roles'; end if;
  select private.has_studio_role(v_studio, array['viewer']) into ok;
  if not ok then raise exception 'viewer role check failed'; end if;

  if private.current_user_email() is distinct from 'viewer-rls@test.local' then
    raise exception 'current_user_email mismatch: %', private.current_user_email();
  end if;

  raise notice 'studio_rls_helpers OK';
end $$;
