-- Only for the V1 initial bootstrap where admin and internal grant were absent,
-- the target already owned the studio, and the existing profile had a NULL default.
-- Required psql variables: target_user_id, target_studio_id, old_name, new_name,
-- grant_time (platform administrator granted_at from the execution receipt).
-- Default executes a rehearsal followed by ROLLBACK. After approval use -v apply=true.
\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply false
\endif
begin;
set local lock_timeout = '5s';
create temporary table v1_rollback_input on commit drop as
select :'target_user_id'::uuid as user_id, :'target_studio_id'::uuid as studio_id,
       :'old_name'::text as old_name, :'new_name'::text as new_name,
       :'grant_time'::timestamptz as grant_time;

do $$
declare
  target v1_rollback_input%rowtype;
begin
  select * into strict target from v1_rollback_input;
  perform pg_advisory_xact_lock(hashtextextended('bootstrap-studio-owner-v3', 0));
  perform 1 from auth.users where id = target.user_id for update;
  perform 1 from public.studios where id = target.studio_id for update;
  perform 1 from public.studio_members where studio_id = target.studio_id
    and user_id = target.user_id and role = 'owner' and status = 'active' for update;
  if not found then raise exception 'V1_ROLLBACK_OWNER_CHANGED'; end if;

  perform 1 from public.profiles where id = target.user_id and default_studio_id = target.studio_id for update;
  if not found then raise exception 'V1_ROLLBACK_DEFAULT_CHANGED'; end if;
  perform 1 from private.platform_administrators where user_id = target.user_id
    and granted_at = target.grant_time for update;
  if not found then raise exception 'V1_ROLLBACK_ADMIN_GRANT_CHANGED'; end if;
  perform 1 from private.studio_access_grants where studio_id = target.studio_id
    and source = 'internal' and plan = 'business' and ends_at is null and revoked_at is null for update;
  if not found then raise exception 'V1_ROLLBACK_INTERNAL_GRANT_CHANGED'; end if;
  if not exists (select 1 from public.studios where id = target.studio_id
      and name = target.new_name and data_owner_id = target.user_id)
     or exists (select 1 from public.studios where id <> target.studio_id
      and lower(btrim(name)) = lower(btrim(target.old_name))) then
    raise exception 'V1_ROLLBACK_STUDIO_CHANGED';
  end if;
  if not exists (select 1 from private.identity_audit where action = 'platform.bootstrap_grant'
      and entity_id = target.user_id and created_at = target.grant_time)
     or not exists (select 1 from private.identity_audit where action = 'membership.bootstrap_internal'
      and studio_id = target.studio_id and created_at >= target.grant_time) then
    raise exception 'V1_ROLLBACK_MISSING_BOOTSTRAP_AUDIT';
  end if;

  update public.profiles set default_studio_id = null where id = target.user_id;
  update public.studios set name = target.old_name, updated_at = now() where id = target.studio_id;
  delete from private.platform_administrators where user_id = target.user_id;
  delete from private.studio_access_grants where studio_id = target.studio_id and source = 'internal';
  insert into private.identity_audit(action, entity_id, studio_id)
    values ('platform.rollback_v1_initial_bootstrap', target.user_id, target.studio_id);
end
$$;

\if :apply
  commit;
\else
  rollback;
\endif
