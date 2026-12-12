-- Keep existing workspaces and ledger ownership. A pending application grants no workspace access.
alter table public.studios add column suspended_at timestamptz;

create table private.studio_applications (
  id uuid primary key,
  applicant_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 80),
  details text not null check (length(details) <= 2000),
  submitted_details text not null check (length(submitted_details) <= 2000),
  status text not null default 'pending' check (status in ('pending','active','rejected')),
  reason text check (length(reason) <= 1000),
  studio_id uuid unique references public.studios(id) on delete restrict,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete restrict,
  check ((status = 'active') = (studio_id is not null)),
  check ((status = 'pending') = (reviewed_at is null)),
  check ((reviewed_at is null) = (reviewed_by is null)),
  check (status <> 'rejected' or nullif(btrim(reason), '') is not null)
);
create unique index studio_applications_one_pending on private.studio_applications(applicant_id)
where status = 'pending';
create index studio_applications_applicant on private.studio_applications(applicant_id, submitted_at desc);
create index studio_applications_queue on private.studio_applications(status, submitted_at desc, id);
alter table private.studio_applications enable row level security;
revoke all on private.studio_applications from public, anon, authenticated;

create or replace function private.identity_enabled(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users u where u.id = p_user
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= now())
    and (p_user is distinct from auth.uid() or private.current_live_session() is not null));
$$;

create or replace function private.is_studio_member(p_studio_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.studio_members m join public.studios s on s.id = m.studio_id
    where m.studio_id = p_studio_id and s.archived_at is null and s.suspended_at is null
      and m.user_id = (select auth.uid()) and m.status = 'active' and private.identity_enabled(m.user_id)
  );
$$;

-- Close the previous self-provisioning entry point for API roles.
revoke all on function public.create_studio_v2(text, uuid) from public, anon, authenticated;

create function private.assert_studio_identity_v3()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.identity_enabled(auth.uid()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

create function private.studio_application_json_v3(p_app private.studio_applications)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', p_app.id, 'name', p_app.name, 'details', p_app.details, 'status', p_app.status,
    'reason', p_app.reason, 'studioId', p_app.studio_id, 'applicantId', p_app.applicant_id,
    'submittedAt', p_app.submitted_at, 'reviewedAt', p_app.reviewed_at);
$$;

create function private.studio_application_submit_v3(p_name text, p_details text, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.assert_studio_identity_v3();
  v_name text := btrim(p_name);
  v_details text := btrim(coalesce(p_details, ''));
  v_app private.studio_applications%rowtype;
begin
  if p_request_id is null or v_name is null or length(v_name) not between 1 and 80 or length(v_details) > 2000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  -- Serialize applications per applicant and preserve retry identity.
  perform 1 from auth.users where id = v_actor for update;
  perform private.assert_studio_identity_v3();
  select * into v_app from private.studio_applications where id = p_request_id for update;
  if found then
    if v_app.applicant_id <> v_actor or (v_app.name, v_app.submitted_details) is distinct from (v_name, v_details) then
      raise exception 'REQUEST_CONFLICT' using errcode = '23505';
    end if;
    return private.studio_application_json_v3(v_app);
  end if;
  if exists(select 1 from private.studio_applications where applicant_id = v_actor and status = 'pending') then
    raise exception 'APPLICATION_PENDING' using errcode = '23505';
  end if;
  insert into private.studio_applications(id, applicant_id, name, details, submitted_details)
    values (p_request_id, v_actor, v_name, v_details, v_details) returning * into v_app;
  insert into private.identity_audit(actor_id, action, entity_id)
    values (v_actor, 'studio.application.submit', p_request_id);
  return private.studio_application_json_v3(v_app);
end;
$$;

create function private.studio_applications_v3()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid := private.assert_studio_identity_v3();
begin
  return coalesce((select jsonb_agg(private.studio_application_json_v3(app) order by app.submitted_at desc, app.id)
    from (select * from private.studio_applications where applicant_id = v_actor
      order by submitted_at desc, id limit 50) app), '[]'::jsonb);
end;
$$;

create function private.platform_studio_applications_v3(p_status text, p_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if (p_status is not null and p_status not in ('pending','active','rejected'))
    or p_offset is null or p_offset not between 0 and 100000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(private.studio_application_json_v3(app) order by app.submitted_at desc, app.id)
    from (select * from private.studio_applications where p_status is null or status = p_status
      order by submitted_at desc, id limit 50 offset p_offset) app), '[]'::jsonb);
end;
$$;

create function private.platform_review_studio_v3(p_application_id uuid, p_decision text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_status text;
  v_reason text := nullif(btrim(p_reason), '');
  v_studio uuid;
  v_app private.studio_applications%rowtype;
begin
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_decision is null or p_decision not in ('approve','reject')
    or (p_decision = 'reject' and v_reason is null) or length(v_reason) > 1000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  v_status := case p_decision when 'approve' then 'active' else 'rejected' end;
  select * into v_app from private.studio_applications where id = p_application_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  -- Match submission's lock order, and serialize duplicate reviewer actions.
  perform 1 from auth.users where id = v_app.applicant_id for update;
  select * into v_app from private.studio_applications where id = p_application_id for update;
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_app.status <> 'pending' then
    if v_app.status = v_status then return private.studio_application_json_v3(v_app); end if;
    raise exception 'APPLICATION_CLOSED' using errcode = '23514';
  end if;
  if v_status = 'active' then
    if not private.identity_enabled(v_app.applicant_id) then
      raise exception 'APPLICANT_DISABLED' using errcode = '23514';
    end if;
    insert into public.studios(name, created_by, data_owner_id)
      values (v_app.name, v_app.applicant_id, v_app.applicant_id) returning id into v_studio;
    insert into public.studio_members(studio_id, user_id, role)
      values (v_studio, v_app.applicant_id, 'owner');
    insert into public.locations(id, owner_id, studio_id, code, name, is_default)
      values (gen_random_uuid()::text, v_app.applicant_id, v_studio, 'MAIN-' || v_studio::text, '主仓', true);
    update public.profiles set default_studio_id = v_studio
      where id = v_app.applicant_id and default_studio_id is null;
    -- A provisioned studio starts on the existing Free entitlement, with no billing or grant row.
    perform plan from private.studio_membership_effective(v_studio) where plan = 'free';
    if not found then raise exception 'DEFAULT_PLAN_UNAVAILABLE' using errcode = '23514'; end if;
  end if;
  update private.studio_applications set status = v_status, studio_id = v_studio,
    reason = v_reason, reviewed_at = now(), reviewed_by = v_actor
    where id = p_application_id returning * into v_app;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (v_actor, 'studio.application.' || p_decision, p_application_id, v_studio);
  return private.studio_application_json_v3(v_app);
end;
$$;

create function private.platform_studio_state_v3(p_studio_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('suspend','resume') then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  perform 1 from public.studios where id = p_studio_id and archived_at is null for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  update public.studios set suspended_at = case when p_action = 'suspend' then now() end, updated_at = now()
    where id = p_studio_id and (suspended_at is null) = (p_action = 'suspend');
  if found then
    insert into private.identity_audit(actor_id, action, studio_id)
      values (auth.uid(), 'platform.studio.' || p_action, p_studio_id);
  end if;
end;
$$;

create function public.studio_application_submit_v3(p_name text, p_details text, p_request_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.studio_application_submit_v3(p_name, p_details, p_request_id)
$$;
create function public.studio_applications_v3()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.studio_applications_v3()
$$;
create function public.platform_studio_applications_v3(p_status text default 'pending', p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.platform_studio_applications_v3(p_status, p_offset)
$$;
create function public.platform_review_studio_v3(p_application_id uuid, p_decision text, p_reason text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.platform_review_studio_v3(p_application_id, p_decision, p_reason)
$$;
create function public.platform_studio_state_v3(p_studio_id uuid, p_action text)
returns void language sql security invoker set search_path = '' as $$
  select private.platform_studio_state_v3(p_studio_id, p_action)
$$;

revoke all on function private.assert_studio_identity_v3(), private.studio_application_json_v3(private.studio_applications),
  private.studio_application_submit_v3(text,text,uuid), private.studio_applications_v3(),
  private.platform_studio_applications_v3(text,integer), private.platform_review_studio_v3(uuid,text,text),
  private.platform_studio_state_v3(uuid,text), public.studio_application_submit_v3(text,text,uuid),
  public.studio_applications_v3(), public.platform_studio_applications_v3(text,integer),
  public.platform_review_studio_v3(uuid,text,text), public.platform_studio_state_v3(uuid,text)
from public, anon, authenticated;
grant execute on function private.studio_application_submit_v3(text,text,uuid), private.studio_applications_v3(),
  private.platform_studio_applications_v3(text,integer), private.platform_review_studio_v3(uuid,text,text),
  private.platform_studio_state_v3(uuid,text), public.studio_application_submit_v3(text,text,uuid),
  public.studio_applications_v3(), public.platform_studio_applications_v3(text,integer),
  public.platform_review_studio_v3(uuid,text,text), public.platform_studio_state_v3(uuid,text)
to authenticated;

create function private.studio_application_supplement_v3(p_application_id uuid, p_details text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.assert_studio_identity_v3();
  v_details text := btrim(coalesce(p_details, ''));
  v_app private.studio_applications%rowtype;
begin
  if length(v_details) not between 1 and 2000 then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
  select * into v_app from private.studio_applications
    where id = p_application_id and applicant_id = v_actor for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_app.status <> 'pending' then raise exception 'APPLICATION_CLOSED' using errcode = '23514'; end if;
  if v_app.details is distinct from v_details then
    update private.studio_applications set details = v_details where id = p_application_id returning * into v_app;
    insert into private.identity_audit(actor_id, action, entity_id)
      values (v_actor, 'studio.application.supplement', p_application_id);
  end if;
  return private.studio_application_json_v3(v_app);
end;
$$;
create function public.studio_application_supplement_v3(p_application_id uuid, p_details text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.studio_application_supplement_v3(p_application_id, p_details);
$$;
revoke all on function private.studio_application_supplement_v3(uuid,text),
  public.studio_application_supplement_v3(uuid,text) from public, anon, authenticated;
grant execute on function private.studio_application_supplement_v3(uuid,text),
  public.studio_application_supplement_v3(uuid,text) to authenticated;

alter table private.studio_plans
  add column member_limit integer not null default 3 check (member_limit between 1 and 10000),
  add column price_minor integer check (price_minor between 0 and 100000000);
update private.studio_plans set member_limit = case code when 'professional' then 15 when 'business' then 75 else 3 end;
alter table private.studio_membership_config
  add column invite_hours integer not null default 72 check (invite_hours between 1 and 168);

alter table public.studio_members drop constraint studio_members_status_check;
alter table public.studio_members add constraint studio_members_status_check
  check (status in ('active','invited','removed','suspended'));

create function private.studio_invite_duration_v3()
returns interval language sql stable security invoker set search_path = '' as $$
  select make_interval(hours => invite_hours) from private.studio_membership_config;
$$;
create function private.studio_member_cap_v3(p_studio uuid)
returns integer language sql stable security invoker set search_path = '' as $$
  select case when e.status = 'internal' then null else p.member_limit end
  from private.studio_membership_effective(p_studio) e
  join private.studio_plans p on p.code = case when e.status = 'expired' then 'free' else e.plan end;
$$;
create function private.lock_studio_invites_v3(p_studio uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.studios where id = p_studio and archived_at is null and suspended_at is null for update;
  if not found then raise exception 'REVOKED' using errcode = '23514'; end if;
end;
$$;
revoke all on function private.studio_invite_duration_v3(), private.studio_member_cap_v3(uuid),
  private.lock_studio_invites_v3(uuid) from public, anon, authenticated;

create function private.validate_member_update_v3(
  p_studio uuid, p_user uuid, p_old_role text, p_new_role text, p_old_status text, p_new_status text
) returns void language plpgsql security definer set search_path = '' as $$
declare v_cap integer;
begin
  perform private.assert_studio_identity_v3();
  if not private.has_studio_role(p_studio, array['owner']) then
    if not private.has_studio_role(p_studio, array['manager']) or p_user = auth.uid()
      or p_old_role in ('owner','manager') or p_new_role in ('owner','manager') then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;
  -- Owner assignment remains exclusively on the audited transfer path.
  if p_old_role <> 'owner' and p_new_role = 'owner' then
    raise exception 'OWNER_TRANSFER_REQUIRED' using errcode = '42501';
  end if;
  if p_old_status <> 'active' and p_new_status = 'active' then
    perform private.lock_studio_invites_v3(p_studio);
    v_cap := private.studio_member_cap_v3(p_studio);
    if v_cap is not null and (select count(*) from public.studio_members
      where studio_id = p_studio and status = 'active') >= v_cap then
      raise exception 'MEMBER_LIMIT' using errcode = '23514';
    end if;
  end if;
end;
$$;

create function private.guard_direct_member_update_v3()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  -- Audited SECURITY DEFINER membership workflows already authorize their specific changes.
  if current_user = 'authenticated' and (old.role, old.status) is distinct from (new.role, new.status) then
    perform private.validate_member_update_v3(old.studio_id, old.user_id, old.role, new.role, old.status, new.status);
  end if;
  return new;
end;
$$;
revoke all on function private.guard_direct_member_update_v3(),
  private.validate_member_update_v3(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function private.validate_member_update_v3(uuid,uuid,text,text,text,text) to authenticated;
create trigger authentication_v3_direct_member_update before update of role, status on public.studio_members
for each row execute function private.guard_direct_member_update_v3();

create or replace function public.platform_manage_v2(p_action text, p_target uuid default null, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
  v_studio uuid;
begin
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_offset is null or p_offset < 0 or p_offset > 100000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  case p_action
    when 'overview' then
      select jsonb_build_object('users', (select count(*) from auth.users),
        'studios', (select count(*) from public.studios where archived_at is null),
        'archived', (select count(*) from public.studios where archived_at is not null),
        'activeMembers', (select count(*) from public.studio_members where status = 'active')) into v_result;
    when 'users' then
      select jsonb_agg(x) into v_result from (select id, email, email_confirmed_at, banned_until, created_at
        from auth.users order by created_at desc, id limit 50 offset p_offset) x;
    when 'studios' then
      select jsonb_agg(x) into v_result from (select id, name, archived_at, created_at,
        case when archived_at is not null then 'archived' when suspended_at is not null then 'suspended'
          else 'active' end as lifecycle
        from public.studios order by created_at desc, id limit 50 offset p_offset) x;
    when 'members' then
      if p_target is null then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
      select jsonb_agg(x) into v_result from (select id, user_id, role, status, created_at
        from public.studio_members where studio_id = p_target order by created_at desc, id limit 50 offset p_offset) x;
    when 'invites' then
      if p_target is null then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
      select jsonb_agg(x) into v_result from (select id, email, role, expires_at, accepted_at, declined_at, revoked_at
        from public.studio_invites where studio_id = p_target order by created_at desc, id limit 50 offset p_offset) x;
    when 'audit' then
      select jsonb_agg(x) into v_result from (select actor_id, action, entity_id, studio_id, created_at
        from private.identity_audit order by id desc limit 50 offset p_offset) x;
    when 'studio_archive', 'studio_restore' then
      update public.studios set archived_at = case when p_action = 'studio_archive' then coalesce(archived_at, now()) end
        where id = p_target returning id into v_studio;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      v_result := jsonb_build_object('ok', true);
    when 'member_remove' then
      update public.studio_members set status = 'removed' where id = p_target and role <> 'owner'
        and status = 'active' returning studio_id into v_studio;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      v_result := jsonb_build_object('ok', true);
    when 'invite_revoke' then
      update public.studio_invites set revoked_at = now() where id = p_target and accepted_at is null
        and declined_at is null and revoked_at is null returning studio_id into v_studio;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      v_result := jsonb_build_object('ok', true);
    when 'disable', 'enable', 'revoke_sessions' then
      if p_target is null or p_target = v_actor then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
      -- Platform administrators can't disable or revoke one another through the web console.
      if exists(select 1 from private.platform_administrators where user_id = p_target) then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;
      perform 1 from auth.users where id = p_target for update;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      if p_action = 'disable' then
        -- Lock affected studios in a consistent order before checking the owner invariant.
        perform 1 from public.studios s where exists (
          select 1 from public.studio_members m where m.studio_id = s.id
            and m.user_id = p_target and m.role = 'owner' and m.status = 'active'
        ) order by s.id for update;
        if exists (
          select 1 from public.studio_members m where m.user_id = p_target
            and m.role = 'owner' and m.status = 'active' and not exists (
              select 1 from public.studio_members other where other.studio_id = m.studio_id
                and other.user_id <> p_target and other.role = 'owner' and other.status = 'active'
                and private.identity_enabled(other.user_id)
            )
        ) then raise exception 'LAST_OWNER' using errcode = '23514'; end if;
        update auth.users set banned_until = 'infinity'::timestamptz where id = p_target;
      elsif p_action = 'enable' then
        update auth.users set banned_until = null where id = p_target;
      end if;
      if p_action <> 'enable' then delete from auth.sessions where user_id = p_target; end if;
      v_result := jsonb_build_object('ok', true);
    else raise exception 'INVALID_INPUT' using errcode = '22023';
  end case;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (v_actor, 'platform.' || p_action,
      case when p_action in ('disable','enable','revoke_sessions','member_remove','invite_revoke') then p_target end,
      coalesce(v_studio, case when p_action in ('members','invites') then p_target end));
  return coalesce(v_result, '[]'::jsonb);
end;
$$;

create or replace function public.manage_studio_v2(p_studio_id uuid, p_action text, p_target uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_target uuid;
begin
  perform 1 from public.studios where id = p_studio_id and suspended_at is null for update;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.identity_enabled(v_actor) or not exists(select 1 from public.studio_members
    where studio_id = p_studio_id and user_id = v_actor and role = 'owner' and status = 'active') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  case p_action
    when 'archive' then update public.studios set archived_at = coalesce(archived_at, now()) where id = p_studio_id;
    when 'restore' then update public.studios set archived_at = null where id = p_studio_id;
    when 'transfer' then
      select user_id into v_target from public.studio_members where studio_id = p_studio_id and id = p_target and status = 'active';
      if v_target is null or v_target = v_actor or not private.identity_enabled(v_target)
        or not private.has_studio_role(p_studio_id, array['owner']) then
        raise exception 'INVALID_INPUT' using errcode = '22023';
      end if;
      update public.studio_members set role = 'owner'
      where studio_id = p_studio_id and user_id = v_target and status = 'active';
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      update public.studio_members set role = 'manager' where studio_id = p_studio_id and user_id = v_actor;
    else raise exception 'INVALID_INPUT' using errcode = '22023';
  end case;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (v_actor, 'studio.' || p_action, p_target, p_studio_id);
end;
$$;

create or replace function private.studio_has_capability(p_studio_id uuid, p_capability text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p_capability in ('historyRead','basicExport') then true
      when e.status = 'expired' then false
      when e.status = 'internal' then p_capability in ('coreWrite','counter','storefront')
      when p_capability = 'coreWrite' then p.core_write
      when p_capability = 'counter' then p.core_write and p.counter
      when p_capability = 'storefront' then p.core_write and p.storefront
      else false
    end
    from public.studios s cross join private.studio_membership_effective(p_studio_id) e
    join private.studio_plans p on p.code = e.plan
    where s.id = p_studio_id and s.archived_at is null and s.suspended_at is null
  ), false);
$$;

create or replace function private.manage_studio_membership(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_studio uuid;
  v_source text;
  v_name text;
  v_plan text;
  v_ends timestamptz;
  v_before jsonb;
  v_after jsonb;
begin
  if auth.uid() is null or not public.platform_access_v2() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  case p_action
  when 'config' then
    return jsonb_build_object(
      'trialDays', (select trial_days from private.studio_membership_config),
      'inviteHours', (select invite_hours from private.studio_membership_config),
      'plans', (select jsonb_agg(to_jsonb(p) order by p.code) from private.studio_plans p));
  when 'studio' then
    v_studio := (p_payload->>'studioId')::uuid;
    select name into v_name from public.studios where id = v_studio;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    return jsonb_build_object('name', v_name,
      'grants', coalesce((select jsonb_agg(to_jsonb(g) order by g.source)
        from private.studio_access_grants g where g.studio_id = v_studio), '[]'::jsonb),
      'trial', (select to_jsonb(t) from private.studio_trials t where t.studio_id = v_studio));
  when 'setTrialDays' then
    select to_jsonb(c) into v_before from private.studio_membership_config c for update;
    update private.studio_membership_config c set trial_days = (p_payload->>'trialDays')::integer
      returning to_jsonb(c) into v_after;
  when 'setInviteHours' then
    select to_jsonb(c) into v_before from private.studio_membership_config c for update;
    update private.studio_membership_config c set invite_hours = (p_payload->>'inviteHours')::integer
      returning to_jsonb(c) into v_after;
  when 'setPlan' then
    v_plan := p_payload->>'plan';
    select to_jsonb(p) into v_before from private.studio_plans p where code = v_plan for update;
    if not found then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
    update private.studio_plans p set
      core_write = (p_payload->>'coreWrite')::boolean,
      counter = (p_payload->>'counter')::boolean,
      storefront = (p_payload->>'storefront')::boolean,
      member_limit = coalesce((p_payload->>'memberLimit')::integer, p.member_limit),
      price_minor = case when p_payload ? 'priceMinor' then (p_payload->>'priceMinor')::integer else p.price_minor end
      where code = v_plan returning to_jsonb(p) into v_after;
  when 'grant', 'revoke' then
    v_studio := (p_payload->>'studioId')::uuid;
    v_source := p_payload->>'source';
    v_plan := p_payload->>'plan';
    v_ends := (p_payload->>'endsAt')::timestamptz;
    perform 1 from public.studios where id = v_studio and archived_at is null for update;
    if not found or v_source is null or v_source not in ('internal','subscription') then
      raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;
    select to_jsonb(g) into v_before from private.studio_access_grants g
      where g.studio_id = v_studio and g.source = v_source;
    if p_action = 'grant' then
      if v_plan is null or v_plan not in ('professional','business')
        or (v_source = 'subscription' and v_ends is null)
        or coalesce(v_ends <= statement_timestamp() or not isfinite(v_ends), false) then
        raise exception 'INVALID_INPUT' using errcode = '22023';
      end if;
      insert into private.studio_access_grants as g (studio_id, source, plan, ends_at)
        values (v_studio, v_source, v_plan, v_ends)
        on conflict (studio_id, source) do update set
          plan = excluded.plan, ends_at = excluded.ends_at, revoked_at = null
        returning to_jsonb(g) into v_after;
    else
      update private.studio_access_grants g set revoked_at = coalesce(g.revoked_at, statement_timestamp())
        where g.studio_id = v_studio and g.source = v_source returning to_jsonb(g) into v_after;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    end if;
  else raise exception 'INVALID_INPUT' using errcode = '22023';
  end case;
  insert into private.identity_audit(actor_id, action, studio_id, membership_change)
    values (auth.uid(), 'membership.' || p_action, v_studio,
      jsonb_build_object('before', v_before, 'after', v_after));
  return jsonb_build_object('updated', true);
end;
$$;

-- Invitation edits go through authenticated RPCs. The existing token digest and audit trail are retained.
revoke insert, update, delete on public.studio_invites from public, anon, authenticated;
revoke update (revoked_at) on public.studio_invites from public, anon, authenticated;
revoke execute on function public.rotate_studio_invite_v2(uuid,text) from public, anon, authenticated;
drop policy if exists studio_invites_select on public.studio_invites;
create policy studio_invites_select on public.studio_invites for select to authenticated
  using (private.has_studio_role(studio_id, array['owner','manager']));

create index if not exists identity_audit_invite_actor_idx
  on private.identity_audit(actor_id, created_at)
  where action in ('invite.create','invite.rotate');
create index if not exists identity_audit_invite_studio_idx
  on private.identity_audit(studio_id, created_at)
  where action in ('invite.create','invite.rotate');

create function private.write_studio_invite_v3(
  p_action text, p_studio_id uuid, p_id uuid, p_email text, p_role text, p_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.assert_studio_identity_v3();
  v_invite public.studio_invites%rowtype;
  v_email text := lower(btrim(p_email));
  v_role text := p_role;
  v_now timestamptz := clock_timestamp();
begin
  if not private.has_studio_role(p_studio_id, array['owner','manager']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform private.lock_studio_invites_v3(p_studio_id);
  if p_action in ('rotate', 'revoke') then
    select * into v_invite from public.studio_invites
      where id = p_id and studio_id = p_studio_id for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    v_email := lower(btrim(v_invite.email));
    v_role := v_invite.role;
  end if;

  -- Serialize with changes to the acting member's role.
  perform 1 from public.studio_members
    where studio_id = p_studio_id and user_id = v_actor and status = 'active'
      and (role = 'owner' or (role = 'manager' and v_role in ('roaster','viewer')))
    for share;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  if p_action = 'revoke' then
    if v_invite.accepted_at is not null or v_invite.declined_at is not null then
      raise exception 'INVITE_CLOSED' using errcode = '23514';
    end if;
    update public.studio_invites set revoked_at = v_now where id = p_id and revoked_at is null;
    return null;
  end if;
  if p_action is null or p_action not in ('create','rotate') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
    or v_role is null or v_role not in ('manager','roaster','viewer') or v_email is null
    or length(v_email) > 254 or v_email !~ '^[^[:space:]@,<>]+@[^[:space:]@,<>]+\.[^[:space:]@,<>]+$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if p_action = 'create' and exists (
    select 1 from public.studio_invites where studio_id = p_studio_id and lower(btrim(email)) = v_email
      and accepted_at is null and revoked_at is null and declined_at is null and expires_at > v_now
  ) then raise exception 'INVITE_EXISTS' using errcode = '23505'; end if;
  if p_action = 'rotate' and (v_invite.accepted_at is not null
    or v_invite.revoked_at is not null or v_invite.declined_at is not null) then
    raise exception 'INVITE_CLOSED' using errcode = '23514';
  end if;

  -- The studio lock serializes same-studio counters. The actor lock covers parallel sends to different studios.
  perform pg_advisory_xact_lock(hashtextextended('studio-invite-send:' || v_actor::text, 0));
  if (select count(*) from private.identity_audit
      where actor_id = v_actor and action in ('invite.create','invite.rotate')
        and created_at > v_now - interval '1 hour') >= 12
    or (select count(*) from private.identity_audit
      where studio_id = p_studio_id and action in ('invite.create','invite.rotate')
        and created_at > v_now - interval '24 hours') >= 30
    or (select count(*) from private.identity_audit a join public.studio_invites i on i.id = a.entity_id
      where a.studio_id = p_studio_id and lower(btrim(i.email)) = v_email
        and a.action in ('invite.create','invite.rotate') and a.created_at > v_now - interval '1 hour') >= 3 then
    raise exception 'INVITE_RATE_LIMIT';
  end if;

  if p_action = 'create' then
    -- Authentication V2's audit trigger records invite.create.
    insert into public.studio_invites(studio_id,email,role,token_hash,expires_at,invited_by)
      values(p_studio_id,v_email,v_role,p_hash,v_now + private.studio_invite_duration_v3(),v_actor)
      returning * into v_invite;
  else
    update public.studio_invites set token_hash = p_hash,
      expires_at = v_now + private.studio_invite_duration_v3(), invited_by = v_actor
      where id = p_id returning * into v_invite;
    insert into private.identity_audit(actor_id,action,entity_id,studio_id)
      values(v_actor,'invite.rotate',p_id,p_studio_id);
  end if;
  return jsonb_build_object('id',v_invite.id,'email',v_invite.email,'role',v_invite.role,
    'expires_at',v_invite.expires_at,'studio_id',v_invite.studio_id);
end;
$$;
revoke all on function private.write_studio_invite_v3(text,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function private.write_studio_invite_v3(text,uuid,uuid,text,text,text) to authenticated;

create function public.create_studio_invite_v3(p_studio_id uuid,p_email text,p_role text,p_hash text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.write_studio_invite_v3('create',p_studio_id,null,p_email,p_role,p_hash);
$$;
create function public.rotate_studio_invite_v3(p_studio_id uuid,p_id uuid,p_hash text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.write_studio_invite_v3('rotate',p_studio_id,p_id,null,null,p_hash);
$$;
create function public.revoke_studio_invite_v3(p_studio_id uuid,p_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform private.write_studio_invite_v3('revoke',p_studio_id,p_id,null,null,null);
end;
$$;
revoke all on function public.create_studio_invite_v3(uuid,text,text,text),
  public.rotate_studio_invite_v3(uuid,uuid,text), public.revoke_studio_invite_v3(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.create_studio_invite_v3(uuid,text,text,text),
  public.rotate_studio_invite_v3(uuid,uuid,text), public.revoke_studio_invite_v3(uuid,uuid)
  to authenticated;

create or replace function private.respond_to_studio_invite(p_token_hash text, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.assert_studio_identity_v3();
  v_email text;
  v_studio_id uuid;
  v_invite public.studio_invites%rowtype;
  v_member public.studio_members%rowtype;
  v_role text;
  v_cap integer;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  select lower(btrim(email)) into v_email from auth.users where id = v_actor;
  select studio_id into v_studio_id from public.studio_invites
    where token_hash = p_token_hash and lower(btrim(email)) = v_email;
  if not found then
    if exists(select 1 from public.studio_invites where token_hash = p_token_hash) then
      raise exception 'EMAIL_MISMATCH' using errcode = '42501';
    end if;
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  -- Match create, resend and revoke lock ordering. Re-read the token after locking.
  perform private.lock_studio_invites_v3(v_studio_id);
  select * into v_invite from public.studio_invites
    where studio_id = v_studio_id and token_hash = p_token_hash for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_invite.revoked_at is not null then raise exception 'REVOKED'; end if;
  if v_invite.declined_at is not null then
    if not p_accept then return jsonb_build_object('ok',true); end if;
    raise exception 'REVOKED';
  end if;

  select * into v_member from public.studio_members
    where studio_id = v_studio_id and user_id = v_actor for update;
  if v_invite.accepted_at is not null then
    if p_accept and v_invite.accepted_by = v_actor and v_member.status = 'active' then
      return jsonb_build_object('ok', true, 'studioId', v_studio_id, 'role', v_member.role);
    end if;
    raise exception 'USED';
  end if;
  if v_invite.expires_at <= clock_timestamp() then raise exception 'EXPIRED'; end if;

  if p_accept then
    if v_invite.role not in ('manager','roaster','viewer') or not private.identity_enabled(v_invite.invited_by) then
      raise exception 'REVOKED';
    end if;
    perform 1 from public.studio_members where studio_id = v_studio_id and user_id = v_invite.invited_by
      and status = 'active' and (role = 'owner' or (role = 'manager' and v_invite.role in ('roaster','viewer')))
      for share;
    if not found or v_member.status = 'suspended' then raise exception 'REVOKED'; end if;

    if v_member.status = 'active' then
      v_role := v_member.role;
    else
      if v_member.role = 'owner' then raise exception 'REVOKED'; end if;
      v_cap := private.studio_member_cap_v3(v_studio_id);
      if v_cap is not null and (select count(*) from public.studio_members
        where studio_id = v_studio_id and status = 'active') >= v_cap then
        raise exception 'MEMBER_LIMIT' using errcode = '23514';
      end if;
      insert into public.studio_members(studio_id,user_id,role,status)
        values(v_studio_id,v_actor,v_invite.role,'active')
        on conflict(studio_id,user_id) do update set role = excluded.role, status = 'active'
        returning role into v_role;
    end if;
    update public.studio_invites set accepted_at = clock_timestamp(), accepted_by = v_actor where id = v_invite.id;
  else
    update public.studio_invites set declined_at = clock_timestamp() where id = v_invite.id;
  end if;
  insert into private.identity_audit(actor_id,action,entity_id,studio_id)
    values(v_actor,case when p_accept then 'invite.accept' else 'invite.decline' end,v_invite.id,v_studio_id);
  return jsonb_build_object('ok', true, 'studioId', v_studio_id, 'role', v_role);
end;
$$;


create function public.mp_read_public_trace(p_code_hash text, p_storefront_id text)
returns jsonb
language sql stable
security invoker
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'productName', trace.product_name,
    'lotCode', trace.lot_code,
    'packedAt', trace.packed_at,
    'events', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'stage', btrim(item->>'stage'),
        'title', btrim(item->>'title'),
        'occurredAt', case when jsonb_typeof(item->'occurredAt')='string'
          then left(btrim(item->>'occurredAt'),40) end,
        'location', case when jsonb_typeof(item->'location')='string'
          then left(btrim(item->>'location'),120) end,
        'note', case when jsonb_typeof(item->'note')='string'
          then left(btrim(item->>'note'),500) end
      )) order by sequence)
      from jsonb_array_elements(trace.events) with ordinality as public_event(item,sequence)
      where jsonb_typeof(item->'stage')='string' and length(btrim(item->>'stage')) between 1 and 40
        and jsonb_typeof(item->'title')='string' and length(btrim(item->>'title')) between 1 and 120
    ), '[]'::jsonb)
  ))
  from public.mp_trace_publications trace
  join public.mp_storefronts store
    on (store.id,store.studio_id,store.owner_id)=(trace.storefront_id,trace.studio_id,trace.owner_id)
  join public.studios studio on studio.id=trace.studio_id
  join public.finished_lots lot
    on (lot.id,lot.studio_id,lot.owner_id)=(trace.finished_lot_id,trace.studio_id,trace.owner_id)
  where trace.code_hash=p_code_hash and trace.published_at<=now() and trace.revoked_at is null
    and (p_storefront_id is null or trace.storefront_id=p_storefront_id)
    and studio.archived_at is null and studio.suspended_at is null
    and store.status='active' and not lot.is_demo and lot.quality_status='released'
    and exists (
      select 1 from public.mp_catalog_skus mapping
      join public.skus sku on sku.id=mapping.internal_sku_id and sku.product_id=mapping.product_id
      join public.mp_official_menu_skus menu on menu.mp_sku_id=mapping.mp_sku_id
      where mapping.storefront_id=store.id and mapping.enabled and sku.id=lot.sku_id
        and sku.studio_id=lot.studio_id and sku.owner_id=lot.owner_id
        and sku.net_weight_grams=menu.net_weight_grams and sku.unit_label=menu.unit_label
        and mapping.price_minor=menu.price_minor
    );
$$;

revoke all on function public.mp_read_public_trace(text,text) from public, anon, authenticated;
grant execute on function public.mp_read_public_trace(text,text) to service_role;

create or replace function public.mp_read_public_trace(p_code_hash text)
returns jsonb
language sql stable
security invoker
set search_path = ''
as $$
  select public.mp_read_public_trace(p_code_hash, null::text);
$$;


-- Preserve legacy rows while requiring a populated, immutable studio for new or changed records.
-- Match all existing single-column FKs between scoped tables, including V2's omitted child and SKU tables.
do $$
declare
  v_table record;
  v_edge record;
begin
  for v_table in
    select c.oid, c.relname, a.attnotnull from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = 'studio_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    if not v_table.attnotnull then
      execute format('alter table public.%I add constraint studio_scope_required check (studio_id is not null) not valid', v_table.relname);
    end if;
    if not exists(select 1 from pg_catalog.pg_trigger
      where tgrelid = v_table.oid and tgname = 'authentication_v2_immutable_tenant') then
      execute format('create trigger authentication_v3_immutable_tenant before update of studio_id on public.%I
        for each row execute function private.prevent_tenant_move()', v_table.relname);
    end if;
    for v_edge in
      select k.oid, parent.relname as parent_table, src.attname as source_column, dst.attname as target_column,
        format_type(dst.atttypid, dst.atttypmod) as target_type
      from pg_catalog.pg_constraint k
      join pg_catalog.pg_class parent on parent.oid = k.confrelid
      join pg_catalog.pg_namespace n on n.oid = parent.relnamespace and n.nspname = 'public'
      join pg_catalog.pg_attribute src on src.attrelid = k.conrelid and src.attnum = k.conkey[1]
      join pg_catalog.pg_attribute dst on dst.attrelid = k.confrelid and dst.attnum = k.confkey[1]
      where k.conrelid = v_table.oid and k.contype = 'f' and cardinality(k.conkey) = 1
        and exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = parent.oid
          and a.attname = 'studio_id' and not a.attisdropped)
        and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = v_table.oid
          and t.tgname = 'authentication_v2_scope_' || k.oid and t.tgenabled <> 'D')
    loop
      execute format('create trigger %I before insert or update of %I, studio_id on public.%I
        for each row execute function private.require_tenant_reference(%L,%L,%L,%L,%L)',
        'authentication_v3_scope_' || v_edge.oid, v_edge.source_column, v_table.relname,
        'public', v_edge.parent_table, v_edge.source_column, v_edge.target_column, v_edge.target_type);
    end loop;
  end loop;
end;
$$;

-- Service-role merchant transactions check tenant lifecycle, verified identity, current roster
-- and entitlement independently of the gateway dispatch.
create function private.require_mp_staff_v3(p_studio_id uuid, p_actor_id uuid, p_roles text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.identity_enabled(p_actor_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.studios where id = p_studio_id and archived_at is null and suspended_at is null for share;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.studio_members
    where studio_id = p_studio_id and user_id = p_actor_id and status = 'active' and role = any(p_roles) for share;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.studio_has_capability(p_studio_id, 'storefront') then
    raise exception 'ENTITLEMENT_REQUIRED' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_mp_staff_v3(uuid,uuid,text[]) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.require_mp_staff_v3(uuid,uuid,text[]) to service_role;

create or replace function public.mp_assert_merchant_write(p_studio_id uuid, p_actor_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.require_mp_staff_v3(p_studio_id, p_actor_id, array['owner','manager','roaster']);
$$;
create or replace function public.mp_assert_trace_publisher(p_studio_id uuid, p_actor_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.require_mp_staff_v3(p_studio_id, p_actor_id, array['owner','manager']);
$$;

-- Public catalogue data is prepared for the active storefront configured on the gateway.
create or replace function public.mp_read_public_catalog(p_storefront_id text)
returns table (
  product_id text, product_name text, sku_id text, sku_name text, net_weight_grams integer,
  unit_label text, price_minor integer, bake_level text, in_stock boolean
)
language sql stable
security invoker
set search_path = ''
as $$
  select m.mp_product_id, m.product_name, m.mp_sku_id, m.sku_name, m.net_weight_grams,
    m.unit_label, m.price_minor, m.bake_level, exists (
      select 1 from public.finished_lots lot
       where lot.studio_id = sf.studio_id and lot.owner_id = sf.owner_id and lot.sku_id = s.id
         and lot.quality_status = 'released' and lot.released_bags > lot.reserved_bags
    )
  from public.mp_storefronts sf
  join public.studios studio on studio.id = sf.studio_id and studio.archived_at is null and studio.suspended_at is null
  join public.mp_catalog_skus c on c.storefront_id = sf.id
  join public.mp_official_menu_skus m on m.mp_sku_id = c.mp_sku_id
  join public.skus s on s.id = c.internal_sku_id and s.product_id = c.product_id
  where sf.id = p_storefront_id and sf.status = 'active' and m.active and c.enabled and c.price_minor = m.price_minor
    and s.studio_id = sf.studio_id and s.owner_id = sf.owner_id
    and s.net_weight_grams = m.net_weight_grams and s.unit_label = m.unit_label
  order by m.mp_product_id, m.net_weight_grams, m.mp_sku_id
  limit 500;
$$;
-- Inventory RPC receipts contain business payloads. Only private ledger helpers can read them.
alter table public.studio_rpc_idempotency enable row level security;
revoke all on public.studio_rpc_idempotency from public, anon, authenticated;

-- The consumer schema keeps storefront/account IDs as the existing scope anchors.
-- Check mismatched links without adding another tenant field to those child tables.
create function private.guard_mp_scoped_links_v3()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  case tg_table_name
  when 'mp_customer_accounts' then
    if tg_op = 'UPDATE' and (old.owner_id, old.storefront_id) is distinct from (new.owner_id, new.storefront_id) then
      raise exception 'STUDIO_SCOPE_IMMUTABLE' using errcode = '23514';
    end if;
    select true into v_ok from public.mp_storefronts sf
      where (sf.id, sf.studio_id, sf.owner_id) = (new.storefront_id, new.studio_id, new.owner_id) for key share;
  when 'mp_catalog_skus' then
    if tg_op = 'UPDATE' and old.storefront_id <> new.storefront_id then
      raise exception 'STUDIO_SCOPE_IMMUTABLE' using errcode = '23514';
    end if;
    select true into v_ok from public.mp_storefronts sf
    join public.products p on (p.studio_id, p.owner_id) = (sf.studio_id, sf.owner_id)
    join public.skus sku on (sku.studio_id, sku.owner_id, sku.product_id) = (sf.studio_id, sf.owner_id, p.id)
    where (sf.id, p.id, sku.id) = (new.storefront_id, new.product_id, new.internal_sku_id) for key share of sf,p,sku;
  when 'mp_orders' then
    if tg_op = 'UPDATE' and (old.owner_id, old.storefront_id, old.customer_account_id)
       is distinct from (new.owner_id, new.storefront_id, new.customer_account_id) then
      raise exception 'STUDIO_SCOPE_IMMUTABLE' using errcode = '23514';
    end if;
    select true into v_ok from public.mp_customer_accounts customer join public.mp_storefronts sf
      on (sf.id, sf.studio_id, sf.owner_id) = (customer.storefront_id, customer.studio_id, customer.owner_id)
    where (customer.id, sf.id, sf.studio_id, sf.owner_id) =
      (new.customer_account_id, new.storefront_id, new.studio_id, new.owner_id) for key share of customer,sf;
  when 'mp_order_items' then
    if tg_op = 'UPDATE' and old.order_id <> new.order_id then
      raise exception 'STUDIO_SCOPE_IMMUTABLE' using errcode = '23514';
    end if;
    select true into v_ok from public.mp_orders o
      join public.mp_catalog_skus mapping on mapping.storefront_id = o.storefront_id
      join public.skus sku on (sku.id, sku.studio_id, sku.owner_id) = (mapping.internal_sku_id, o.studio_id, o.owner_id)
      where (o.id, mapping.id, sku.id) = (new.order_id, new.mp_catalog_sku_id, new.internal_sku_id)
      for key share of o,mapping,sku;
    if v_ok and tg_op = 'INSERT' then
      perform 1 from public.mp_catalog_skus mapping
        join public.mp_official_menu_skus menu on menu.mp_sku_id = mapping.mp_sku_id
        where mapping.id = new.mp_catalog_sku_id and mapping.enabled and menu.active
          and mapping.price_minor = menu.price_minor and new.unit_price_minor = menu.price_minor
        for share of mapping,menu;
      if not found then raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001'; end if;
    end if;
  when 'mp_order_reservations' then
    select true into v_ok from public.mp_orders o
      join public.mp_order_items item on item.order_id = o.id
      join public.finished_lots lot on (lot.studio_id, lot.owner_id, lot.sku_id) = (o.studio_id, o.owner_id, item.internal_sku_id)
      where (o.id, o.studio_id, item.id, lot.id) = (new.order_id, new.studio_id, new.order_item_id, new.finished_lot_id)
      for key share of o,item,lot;
  when 'mp_shipments' then
    select true into v_ok from public.mp_orders o
      where (o.id, o.studio_id, o.owner_id) = (new.order_id, new.studio_id, new.owner_id) for key share;
  when 'mp_shipment_lines' then
    select true into v_ok from public.mp_shipments shipment
      join public.mp_order_reservations reservation on (reservation.order_id, reservation.studio_id) =
        (shipment.order_id, shipment.studio_id)
      where (shipment.id, reservation.id, reservation.order_item_id, reservation.finished_lot_id) =
        (new.shipment_id, new.reservation_id, new.order_item_id, new.finished_lot_id)
      for key share of shipment,reservation;
  else
    raise exception 'UNSUPPORTED_CONSUMER_LINK_TABLE' using errcode = '23514';
  end case;
  if v_ok is distinct from true then raise exception 'STUDIO_SCOPE_MISMATCH' using errcode = '23514'; end if;
  return new;
end;
$$;
revoke all on function private.guard_mp_scoped_links_v3() from public, anon, authenticated;

create trigger authentication_v3_mp_link before insert or update of studio_id, owner_id, storefront_id on public.mp_customer_accounts
for each row execute function private.guard_mp_scoped_links_v3();
create trigger authentication_v3_mp_link before insert or update of storefront_id, product_id, internal_sku_id on public.mp_catalog_skus
for each row execute function private.guard_mp_scoped_links_v3();
create trigger authentication_v3_mp_link before insert or update of studio_id, owner_id, storefront_id, customer_account_id on public.mp_orders
for each row execute function private.guard_mp_scoped_links_v3();
create trigger authentication_v3_mp_link before insert or update of order_id, mp_catalog_sku_id, internal_sku_id on public.mp_order_items
for each row execute function private.guard_mp_scoped_links_v3();
create trigger authentication_v3_mp_link before insert or update of studio_id, order_id, order_item_id, finished_lot_id on public.mp_order_reservations
for each row execute function private.guard_mp_scoped_links_v3();
create trigger authentication_v3_mp_link before insert or update of studio_id, owner_id, order_id on public.mp_shipments
for each row execute function private.guard_mp_scoped_links_v3();
create trigger authentication_v3_mp_link before insert or update of shipment_id, reservation_id, order_item_id, finished_lot_id on public.mp_shipment_lines
for each row execute function private.guard_mp_scoped_links_v3();

create or replace function public.mp_read_retail_quote(
  p_storefront_id text, p_studio_id uuid, p_owner_id uuid, p_skus text[]
) returns table (
  sku_id text, product_id text, product_name text, sku_name text, price_minor integer,
  stock_key text, available_bags bigint
)
language sql stable
security invoker
set search_path = ''
as $$
  select m.mp_sku_id, m.mp_product_id, m.product_name, m.sku_name, m.price_minor, s.id,
    coalesce((select sum(l.released_bags-l.reserved_bags)
      from public.finished_lots l
      where l.studio_id = p_studio_id and l.owner_id = p_owner_id and l.sku_id = s.id
        and l.quality_status = 'released'), 0)
    from public.mp_storefronts sf
    join public.studios studio on studio.id = sf.studio_id and studio.archived_at is null and studio.suspended_at is null
    join public.mp_catalog_skus c on c.storefront_id = sf.id
    join public.mp_official_menu_skus m on m.mp_sku_id = c.mp_sku_id
    join public.skus s on s.id = c.internal_sku_id and s.product_id = c.product_id
   where sf.id = p_storefront_id and sf.studio_id = p_studio_id and sf.owner_id = p_owner_id
     and sf.status = 'active' and m.active and c.enabled and c.price_minor = m.price_minor
     and s.studio_id = p_studio_id and s.owner_id = p_owner_id and m.mp_sku_id = any(p_skus);
$$;
