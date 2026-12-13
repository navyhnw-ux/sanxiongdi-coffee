-- Run with psql using an explicitly selected database. Default mode is read-only.
-- Supply target_user_id, target_studio_id, expected_studio_name, expected_data_owner_id.
-- Opt in separately with -v apply_platform=true and/or -v apply_owner=true.
-- Existing active Owner is required by default. Only isolated new-owner fixtures may explicitly opt out.
-- Supply desired_studio_name only for an explicitly approved rename of the selected UUID.
\set ON_ERROR_STOP on
\if :{?apply_platform}
\else
  \set apply_platform false
\endif
\if :{?apply_owner}
\else
  \set apply_owner false
\endif
\if :{?desired_studio_name}
\else
  \set desired_studio_name :expected_studio_name
\endif
\if :{?require_existing_owner}
\else
  \set require_existing_owner true
\endif
\if :{?target_email}
\else
  \set target_email navyhnw@gmail.com
\endif

begin;
create temporary table bootstrap_v3_input on commit drop as
select :'target_user_id'::uuid as user_id, :'target_studio_id'::uuid as studio_id,
  :'target_email'::text as email, :'expected_studio_name'::text as old_name,
  :'desired_studio_name'::text as new_name, :'expected_data_owner_id'::uuid as data_owner_id,
  :'apply_platform'::boolean as apply_platform, :'apply_owner'::boolean as apply_owner,
  :'require_existing_owner'::boolean as require_existing_owner;

do $$
declare
  p bootstrap_v3_input%rowtype;
  v_studio public.studios%rowtype;
  v_match_count integer;
begin
  select * into strict p from bootstrap_v3_input;
  if p.apply_platform or p.apply_owner then
    perform pg_advisory_xact_lock(hashtextextended('bootstrap-studio-owner-v3', 0));
    perform 1 from auth.users where id = p.user_id for update;
    perform 1 from public.studios where id = p.studio_id for update;
  end if;
  select count(*) into v_match_count from auth.users where lower(btrim(email)) = lower(btrim(p.email));
  if v_match_count <> 1 or not exists (
    select 1 from auth.users where id = p.user_id and lower(btrim(email)) = lower(btrim(p.email))
      and email_confirmed_at is not null and (banned_until is null or banned_until <= now())
  ) then raise exception 'BOOTSTRAP_AUTH_IDENTITY_MISMATCH'; end if;
  -- Lock and recheck membership before granting any production privileges.
  if p.require_existing_owner then
    if p.apply_platform or p.apply_owner then
      perform 1 from public.studio_members
        where studio_id = p.studio_id and user_id = p.user_id for update;
    end if;
    if not exists (select 1 from public.studio_members
      where studio_id = p.studio_id and user_id = p.user_id
        and role = 'owner' and status = 'active') then
      raise exception 'BOOTSTRAP_EXISTING_OWNER_REQUIRED';
    end if;
  end if;
  select * into strict v_studio from public.studios where id = p.studio_id;
  if v_studio.name not in (p.old_name, p.new_name) or v_studio.data_owner_id is distinct from p.data_owner_id
    or v_studio.archived_at is not null or v_studio.suspended_at is not null
    or length(btrim(p.new_name)) not between 1 and 80 then
    raise exception 'BOOTSTRAP_STUDIO_STATE_OR_OWNERSHIP_MISMATCH';
  end if;
  if exists(select 1 from public.studios where id <> p.studio_id
    and lower(btrim(name)) in (lower(btrim(p.old_name)), lower(btrim(p.new_name)))) then
    raise exception 'BOOTSTRAP_DUPLICATE_STUDIO_NAME';
  end if;
end;
$$;

select p.user_id, p.studio_id, s.name as existing_name, p.new_name as desired_name, s.data_owner_id,
  u.email_confirmed_at is not null as email_verified, m.role as current_role, m.status as member_status,
  a.user_id is not null as platform_admin, g.plan as internal_plan, g.ends_at, g.revoked_at,
  profile.default_studio_id, p.apply_platform, p.apply_owner
from bootstrap_v3_input p
join auth.users u on u.id = p.user_id
join public.studios s on s.id = p.studio_id
left join public.studio_members m on (m.studio_id, m.user_id) = (p.studio_id, p.user_id)
left join private.platform_administrators a on a.user_id = p.user_id
left join private.studio_access_grants g on g.studio_id = p.studio_id and g.source = 'internal'
left join public.profiles profile on profile.id = p.user_id;

\if :apply_platform
  -- Same guarded insert and audit event as grant-platform-admin.sql.
  with granted as (
    insert into private.platform_administrators(user_id)
      select user_id from bootstrap_v3_input
      on conflict (user_id) do nothing returning user_id
  )
  insert into private.identity_audit(action, entity_id)
    select 'platform.bootstrap_grant', user_id from granted;
\endif

\if :apply_owner
  with changed as (
    insert into public.studio_members as member(studio_id, user_id, role, status)
      select studio_id, user_id, 'owner', 'active' from bootstrap_v3_input
      on conflict(studio_id,user_id) do update set role = 'owner', status = 'active'
      where (member.role, member.status) is distinct from ('owner'::text, 'active'::text)
      returning studio_id, user_id
  )
  insert into private.identity_audit(action, entity_id, studio_id)
    select 'studio.bootstrap_owner', user_id, studio_id from changed;

  with changed as (
    insert into private.studio_access_grants as grant_row(studio_id, source, plan, ends_at, revoked_at)
      select studio_id, 'internal', 'business', null, null from bootstrap_v3_input
      on conflict(studio_id, source) do update set plan = 'business', ends_at = null, revoked_at = null
      where grant_row.plan <> 'business' or grant_row.ends_at is not null or grant_row.revoked_at is not null
      returning studio_id
  )
  insert into private.identity_audit(action, studio_id)
    select 'membership.bootstrap_internal', studio_id from changed;

  with renamed as (
    update public.studios s set name = p.new_name, updated_at = now()
      from bootstrap_v3_input p where s.id = p.studio_id and s.name is distinct from p.new_name returning s.id
  )
  insert into private.identity_audit(action, studio_id)
    select 'studio.bootstrap_rename', id from renamed;

  with changed as (
    insert into public.profiles as profile(id, display_name, studio_name, default_studio_id)
      select user_id, split_part(email, '@', 1), new_name, studio_id from bootstrap_v3_input
      on conflict(id) do update set default_studio_id = excluded.default_studio_id
      where profile.default_studio_id is distinct from excluded.default_studio_id returning id, default_studio_id
  )
  insert into private.identity_audit(action, entity_id, studio_id)
    select 'studio.bootstrap_default', id, default_studio_id from changed;
\endif

commit;
